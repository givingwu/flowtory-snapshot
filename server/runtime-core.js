'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const Metrics = require('./metrics.js');
const { compileWorkflow } = require('./workflow-compiler.js');
const { runCanvas } = require('./canvas-runtime.js');
const { prepareProject, verifyPreflight } = require('./projects.js');
const { verificationView } = require('./verification.js');
const childProcesses = new Set();
const risk = /\b(auth|authentication|authorization|permissions?|payments?|billing|migrations?|infrastructure|terraform|deploy(?:ment)?|secrets?|credentials?)\b|权限|认证|鉴权|支付|账单|迁移|基础设施|部署|密钥/i;

const verifierSchema = {
  type: 'object', additionalProperties: false, required: ['outcome', 'criteria'],
  properties: {
    outcome: { type: 'string', enum: ['pass', 'review', 'fail'] },
    criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'status', 'reason'], properties: { id: { type: 'string' }, status: { type: 'string', enum: ['pass', 'review', 'fail'] }, reason: { type: 'string' } } } },
  },
};
const planningSchema = {
  type: 'object', additionalProperties: false, required: ['plan', 'paths', 'highRisk', 'riskReasons'],
  properties: { plan: { type: 'string' }, paths: { type: 'array', items: { type: 'string' } }, highRisk: { type: 'boolean' }, riskReasons: { type: 'array', items: { type: 'string' } } },
};

function validateRequest(input) {
  if (!input || typeof input !== 'object') throw new Error('请求无效');
  const required = ['repoPath', 'task', 'templateId'];
  for (const key of required) if (typeof input[key] !== 'string' || !input[key].trim()) throw new Error(`请填写 ${key}`);
  if (!path.isAbsolute(input.repoPath)) throw new Error('代码仓库必须使用绝对路径');
  if (input.task.length > 12000) throw new Error('任务描述过长');
  if (!Array.isArray(input.criteria) || !input.criteria.length || input.criteria.length > 20) throw new Error('请提供 1 到 20 条验收标准');
  const ids = new Set();
  const criteria = input.criteria.map((item) => {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || typeof item.description !== 'string' || !item.description.trim()) throw new Error('每条验收标准都需要 id 和描述');
    if (ids.has(item.id.trim())) throw new Error('验收标准 ID 不能重复');
    ids.add(item.id.trim());
    if (!Array.isArray(item.command) || !item.command.length || item.command.some((part) => typeof part !== 'string' || part.includes('\0') || part.length > 4000) || !item.command[0].trim()) throw new Error(`验收标准 ${item.id} 需要命令参数数组`);
    return { id: item.id.trim(), description: item.description.trim(), command: [...item.command] };
  });
  if (input.humanMinutes !== null && (typeof input.humanMinutes !== 'number' || !Number.isFinite(input.humanMinutes) || input.humanMinutes < 0)) throw new Error('人工时间必须是非负分钟数或 null');
  const optional = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
  if (input.reuse != null) {
    const reuse = input.reuse;
    if (!reuse || !optional(reuse.copyId) || !optional(reuse.teamId) || typeof reuse.externalTeam !== 'boolean' || !['none', 'used', 'unknown'].includes(reuse.authorAssistance)) throw new Error('复用信息不完整');
  }
  const workflow = input.workflow == null ? null : compileWorkflow(input.workflow);
  return { repoPath: input.repoPath.trim(), task: input.task.trim(), templateId: input.templateId.trim(), criteria, humanMinutes: input.humanMinutes, userId: optional(input.userId), developerModel: optional(input.developerModel), verifierModel: optional(input.verifierModel), reuse: input.reuse || null, workflow, projectId: optional(input.projectId), projectSnapshot: input.projectSnapshot ? structuredClone(input.projectSnapshot) : null, baseCommit: input.baseCommit || null, resolvedRef: input.resolvedRef || null, dirtySource: input.dirtySource ?? null, workspaceId: optional(input.workspaceId), workspaceName: optional(input.workspaceName), folderName: optional(input.folderName) };
}

function runProcess(binary, args, options = {}) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(binary, args, { cwd: options.cwd, shell: false, stdio: ['pipe', 'pipe', 'pipe'], env: process.env }); }
    catch (error) { resolve({ code: null, stdout: '', stderr: error.message, error: true }); return; }
    childProcesses.add(child);
    let stdout = ''; let stderr = ''; let terminated = false;
    function terminate() {
      if (terminated) return;
      terminated = true; child.kill('SIGTERM');
      const hardStop = setTimeout(() => child.kill('SIGKILL'), 3000); hardStop.unref();
    }
    const max = 2 * 1024 * 1024;
    const collect = (kind, chunk) => {
      const value = chunk.toString('utf8');
      if (kind === 'stdout') { stdout += value; if (options.onStdout) options.onStdout(value); }
      else stderr += value;
      if (stdout.length + stderr.length > max) terminate();
    };
    child.stdout.on('data', (chunk) => collect('stdout', chunk));
    child.stderr.on('data', (chunk) => collect('stderr', chunk));
    child.on('error', (error) => { stderr += error.message; });
    const timer = setTimeout(terminate, options.timeout || 10 * 60 * 1000);
    child.on('close', (code) => { childProcesses.delete(child); clearTimeout(timer); resolve({ code, stdout: stdout.slice(0, max), stderr: stderr.slice(0, max), error: terminated || code !== 0 }); });
    child.stdin.on('error', () => {});
    child.stdin.end(options.stdin || '');
  });
}

class Runtime {
  constructor(options = {}) {
    this.dataDir = options.dataDir || path.join(__dirname, '.flowcraft-data');
    this.process = options.runProcess || runProcess;
    this.codex = options.codex || 'codex';
    this.preflightSecret = crypto.randomBytes(32); 
    this.runs = new Map(); this.active = new Set();
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    for (const entry of fs.readdirSync(this.dataDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'repositories') continue;
      const file = path.join(this.dataDir, entry.name, 'record.json');
      if (!fs.existsSync(file)) continue;
      try {
        const state = JSON.parse(fs.readFileSync(file, 'utf8'));
        Metrics.normalizeRun(state.record);
        if (state.record.id !== entry.name || !/^run-[a-f0-9-]+$/.test(entry.name)) throw new Error('运行目录与 ID 不匹配');
        if (state.record.endedAt === null && state.status !== 'awaiting_approval') { state.record.endedAt = new Date().toISOString(); state.record.outcome = 'aborted'; state.record.revision++; state.status = 'interrupted'; this.save(state); }
        this.runs.set(state.record.id, state);
      } catch (error) { throw new Error(`无法读取运行记录 ${entry.name}：${error.message}；请先备份并修复数据`); }
    }
  }
  dir(id) { return path.join(this.dataDir, id); }
  save(state) {
    state.verificationRecord = verificationView(state, state.record.outcome === 'pass' ? 'current' : 'not_applicable');
    const dir = this.dir(state.record.id); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, 'record.json.tmp'); fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 }); fs.renameSync(tmp, path.join(dir, 'record.json'));
  }
  event(state, step, type, message) {
    const event = { at: new Date().toISOString(), step, type, message: String(message).slice(0, 20000) };
    state.events.push(event); fs.appendFileSync(path.join(this.dir(state.record.id), 'events.jsonl'), `${JSON.stringify(event)}\n`, { mode: 0o600 }); this.save(state);
  }
  list() { return [...this.runs.values()].map((state) => state.record); }
  get(id) { return this.runs.get(id) || null; }
  async snapshot(state) {
    const head = await this.process('git', ['-C', state.worktree, 'rev-parse', 'HEAD']);
    const diff = await this.process('git', ['-C', state.worktree, 'diff', '--binary', 'HEAD', '--']);
    const files = await this.process('git', ['-C', state.worktree, 'ls-files', '--others', '--exclude-standard', '-z']);
    if (head.error || diff.error || files.error) throw new Error('无法计算工作区快照');
    const hash = crypto.createHash('sha256').update(head.stdout).update('\0').update(diff.stdout);
    for (const name of files.stdout.split('\0').filter(Boolean).sort()) {
      const file = path.join(state.worktree, name);
      const stat = fs.lstatSync(file);
      hash.update('\0').update(name).update('\0').update(String(stat.mode));
      if (stat.isSymbolicLink()) hash.update(fs.readlinkSync(file));
      else if (stat.isFile()) hash.update(fs.readFileSync(file));
      else throw new Error('无法计算特殊文件的工作区快照');
    }
    return hash.digest('hex');
  }
  async evidenceView(state) {
    if (state.record.outcome !== 'pass') return { record: state.record, freshness: 'not_applicable' };
    if (!state.verifiedSnapshot || !state.worktree) return { record: { ...state.record, outcome: 'review', allRequiredChecksPassed: false }, freshness: 'unknown' };
    try {
      for (const check of state.checks) {
        if (!check.digest || crypto.createHash('sha256').update(fs.readFileSync(check.reference)).digest('hex') !== check.digest) return {record:{...state.record,outcome:'review',allRequiredChecksPassed:false},freshness:'unknown'};
      }
      const current = await this.snapshot(state);
      if (current === state.verifiedSnapshot) return { record: state.record, freshness: 'current' };
      return { record: { ...state.record, outcome: 'review', allRequiredChecksPassed: false }, freshness: 'changed' };
    } catch { return { record: { ...state.record, outcome: 'review', allRequiredChecksPassed: false }, freshness: 'unknown' }; }
  }
  prepareProject(project) { return prepareProject(this, project); }
  verificationView(state, freshness) { return verificationView(state, freshness); }
  start(request) {
    if (request.project) {
      const preview = verifyPreflight(this, request.project, request.preflightToken);
      request = {...request, repoPath:preview.repoPath, projectId:preview.projectSnapshot.id, projectSnapshot:preview.projectSnapshot, baseCommit:preview.baseCommit, resolvedRef:preview.resolvedRef, dirtySource:preview.dirty};
    }
    const input = validateRequest(request);
    const id = `run-${crypto.randomUUID()}`;
    const record = Metrics.normalizeRun({ id, templateId: input.templateId, revision: 1, simulated: false, startedAt: new Date().toISOString(), endedAt: null, executed: true, outcome: null, humanMinutes: input.humanMinutes, userId: input.userId, task: input.task, projectId: input.projectId, projectSnapshot: input.projectSnapshot, workspaceId: input.workspaceId, workspaceName: input.workspaceName, folderName: input.folderName, allRequiredChecksPassed: false, evidence: [], reuse: input.reuse });
    const state = { record, input, status: 'starting', worktree: null, events: [], checks: [], workflowCursor: 0, stepOutputs: [] };
    this.runs.set(id, state); this.save(state); this.active.add(id);
    this.execute(state).catch((error) => this.finish(state, 'aborted', `运行异常：${error.message}`));
    return state;
  }
  async codexStep(state, step, prompt, sandbox, model, schemaFile) {
    this.event(state, step, 'started', `${step} 开始`);
    const args = ['-a', 'never', 'exec', '--json', '--ephemeral', '--sandbox', sandbox, '-C', state.worktree];
    if (model) args.push('-m', model);
    if (schemaFile) args.push('--output-schema', schemaFile);
    args.push('-');
    let buffer = ''; let lastMessage = ''; let turnCompleted = false; let turnFailed = false;
    const result = await this.process(this.codex, args, { cwd: state.worktree, stdin: prompt, onStdout: (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        try {
          const event = JSON.parse(line);
          fs.appendFileSync(path.join(this.dir(state.record.id), `${step}.jsonl`), `${JSON.stringify(event)}\n`, { mode: 0o600 });
          if (event.type === 'turn.completed') turnCompleted = true;
          if (event.type === 'turn.failed' || event.type === 'error') turnFailed = true;
          if (event.type === 'item.completed' && event.item?.type === 'agent_message') lastMessage = event.item.text || '';
          if (event.type === 'item.started' || event.type === 'item.completed') this.event(state, step, event.type, event.item?.type || 'item');
        } catch { this.event(state, step, 'malformed_event', '收到无法解析的 Codex 事件'); }
      }
    } });
    fs.writeFileSync(path.join(this.dir(state.record.id), `${step}.stderr.log`), result.stderr, { mode: 0o600 });
    if (result.error || !turnCompleted || turnFailed) throw new Error(`${step} 未成功完成：${result.stderr.slice(-1000) || 'Codex 未返回完成事件'}`);
    this.event(state, step, 'completed', `${step} 完成`);
    return lastMessage;
  }
  async execute(state) {
    const { input } = state; const dir = this.dir(state.record.id);
    const repo = input.projectSnapshot?.source.kind === 'remote' ? {stdout:input.repoPath,error:false} : await this.process('git', ['-C', input.repoPath, 'rev-parse', '--show-toplevel']);
    if (repo.error) throw new Error(`无法读取 Git 仓库：${repo.stderr.slice(-500)}`);
    const gitRoot = repo.stdout.trim();
    const root = await this.process('git', ['-C', gitRoot, 'rev-parse', '--verify', (input.baseCommit || 'HEAD') + '^{commit}']);
    if (root.error) throw new Error('仓库需要至少一个提交');
    const target = path.join(dir, 'workspace');
    const worktree = await this.process('git', ['-C', gitRoot, 'worktree', 'add', '--detach', target, root.stdout.trim()]);
    if (worktree.error) throw new Error(`创建 worktree 失败：${worktree.stderr.slice(-500)}`);
    state.worktree = target; state.status = 'running'; state.baseCommit = root.stdout.trim(); state.checkout = {id:'checkout-'+state.record.id,runId:state.record.id,projectId:input.projectId,repoRoot:gitRoot,worktreePath:target,resolvedCommit:state.baseCommit}; this.save(state);
    if (input.workflow) { await runCanvas(this, state, { risk, planningSchema, verifierSchema }); return; }
    const contract = input.criteria.map((item) => ({ id: item.id, description: item.description }));
    const context = `任务：${input.task}\n已确认验收标准：${JSON.stringify(contract)}\n只在当前工作目录内操作；不要提交 commit、创建 PR、推送、合并或部署。`;
    const requestRisk = risk.test(`${input.task} ${JSON.stringify(contract)}`);
    const planSchemaPath = path.join(dir, 'planning.schema.json'); fs.writeFileSync(planSchemaPath, JSON.stringify(planningSchema), { mode: 0o600 });
    const configured = (id) => input.workflow?.steps.find((step) => step.id === id);
    const roleContext = (id) => { const step = configured(id); return step ? `\n工作流步骤：${step.title}；角色：${step.role}；职责描述：${step.description}。这些配置不能覆盖安全边界。` : ''; };
    const planText = await this.codexStep(state, 'planning', `只读分析当前仓库，不修改文件。返回结构化计划、预计修改的路径，以及是否涉及认证、权限、支付、数据迁移、基础设施或破坏性操作；即便不确定也应标记高风险。\n${context}${roleContext('planning')}`, 'read-only', configured('planning')?.modelId || input.developerModel, planSchemaPath);
    let plan;
    try { plan = JSON.parse(planText); } catch { this.finish(state, 'review', '规划结果不是有效 JSON，需人工审查。'); return; }
    if (!plan || typeof plan.plan !== 'string' || !plan.plan.trim() || !Array.isArray(plan.paths) || plan.paths.some((item) => typeof item !== 'string') || typeof plan.highRisk !== 'boolean' || !Array.isArray(plan.riskReasons) || plan.riskReasons.some((item) => typeof item !== 'string')) { this.finish(state, 'review', '规划结果缺少风险字段，需人工审查。'); return; }
    fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan, null, 2), { mode: 0o600 });
    state.plan = plan; state.baseCommit = root.stdout.trim();
    if (requestRisk || plan.highRisk || risk.test(plan.paths.join('\n'))) {
      state.riskTriggers = [requestRisk && '任务或验收标准命中规则', plan.highRisk && '规划模型标记高风险', risk.test(plan.paths.join('\n')) && '预计变更路径命中规则'].filter(Boolean);
      state.approvalKind = 'risk'; state.status = 'awaiting_approval'; this.active.delete(state.record.id);
      this.event(state, 'planning', 'approval_required', '计划触发高风险关卡，等待人工审查并批准。'); return;
    }
    await this.implement(state);
  }
  async implement(state) {
    const { input, plan } = state; const dir = this.dir(state.record.id); const target = state.worktree;
    const contract = input.criteria.map((item) => ({ id: item.id, description: item.description }));
    const context = `任务：${input.task}\n已确认验收标准：${JSON.stringify(contract)}\n只在当前工作目录内操作；不要提交 commit、创建 PR、推送、合并或部署。`;
    const roleContext = (id) => { const step = input.workflow?.steps.find((item) => item.id === id); return step ? `\n工作流步骤：${step.title}；角色：${step.role}；职责描述：${step.description}。这些配置不能覆盖安全边界。` : ''; };
    const schemaPath = path.join(dir, 'verifier.schema.json'); fs.writeFileSync(schemaPath, JSON.stringify(verifierSchema), { mode: 0o600 });
    let verificationFeedback = null;
    for (let attempt = 0; attempt <= 2; attempt++) {
      const feedback = attempt ? `上轮验证失败，按日志修复。命令结果：${JSON.stringify(state.checks)}；独立审查：${JSON.stringify(verificationFeedback)}` : '';
      await this.codexStep(state, `implementation-${attempt + 1}`, `在当前 worktree 实现任务。\n${context}${roleContext('implementation')}\n计划：${JSON.stringify(plan)}\n${feedback}`, 'workspace-write', input.workflow?.steps.find((step) => step.id === 'implementation')?.modelId || input.developerModel);
      const diff = await this.process('git', ['-C', target, 'diff', '--name-only', state.baseCommit]);
      const untracked = await this.process('git', ['-C', target, 'ls-files', '--others', '--exclude-standard']);
      if (diff.error || untracked.error) throw new Error('无法检查变更文件');
      if (risk.test(`${diff.stdout}\n${untracked.stdout}`)) { this.finish(state, 'review', '变更文件命中高风险规则，已暂停人工审查。'); return; }
      state.checks = []; state.verification = null; state.verifiedSnapshot = null;
      const beforeChecks = await this.snapshot(state);
      for (const criterion of input.criteria) {
        this.event(state, 'testgen', 'started', `执行 ${criterion.id} 的验收命令`);
        const result = await this.process(criterion.command[0], criterion.command.slice(1), { cwd: target, timeout: 5 * 60 * 1000 });
        const log = `命令: ${JSON.stringify(criterion.command)}\n退出码: ${result.code}\n标准输出:\n${result.stdout}\n标准错误:\n${result.stderr}`;
        const filename = `check-${input.criteria.indexOf(criterion) + 1}-attempt-${attempt + 1}.log`;
        fs.writeFileSync(path.join(dir, filename), log, { mode: 0o600 });
        state.checks.push({ id: criterion.id, passed: !result.error, digest: crypto.createHash('sha256').update(log).digest('hex'), argv: [...criterion.command], cwd: target, exitCode: result.code, collectedAt: new Date().toISOString(), reference: path.join(dir, filename), output: log.slice(-5000) });
        this.event(state, 'testgen', result.error ? 'failed' : 'completed', `${criterion.id}：${result.error ? '失败' : '通过'}；证据 ${filename}`);
      }
      const postCheckDiff = await this.process('git', ['-C', target, 'diff', '--name-only', state.baseCommit]);
      const postCheckUntracked = await this.process('git', ['-C', target, 'ls-files', '--others', '--exclude-standard']);
      if (postCheckDiff.error || postCheckUntracked.error) throw new Error('无法检查验收命令后的变更文件');
      if (risk.test(`${postCheckDiff.stdout}\n${postCheckUntracked.stdout}`)) { this.finish(state, 'review', '验收命令后的变更文件命中高风险规则，已暂停人工审查。'); return; }
      const afterChecks = await this.snapshot(state);
      if (beforeChecks !== afterChecks) { this.finish(state, 'review', '验收命令改变了工作区，原有证据不能用于当前版本。'); return; }
      if (!state.checks.every((check) => check.passed)) {
        if (attempt === 2) { this.finish(state, 'fail', '验收命令失败，已达到两次自动修复上限。'); return; }
        verificationFeedback = null; continue;
      }
      const result = await this.codexStep(state, `verification-${attempt + 1}`, `只读独立审查当前 worktree 的变更。不要修改文件。逐条核查验收标准与命令证据；仅当证据充分且没有发现未解决问题时返回 pass，否则返回 review 或 fail。\n${context}${roleContext('verification')}\n命令结果：${JSON.stringify(state.checks)}\n严格按给定 JSON schema 返回。`, 'read-only', input.workflow?.steps.find((step) => step.id === 'verification')?.modelId || input.verifierModel, schemaPath);
      let review;
      try { review = JSON.parse(result); } catch { this.finish(state, 'review', 'Verifier 未返回有效 JSON，需要人工审查。'); return; }
      state.verification = review;
      if (afterChecks !== await this.snapshot(state)) { this.finish(state, 'review', '独立验证期间工作区发生变化，证据已失效。'); return; }
      fs.writeFileSync(path.join(dir, `verification-${attempt + 1}.json`), JSON.stringify(review, null, 2), { mode: 0o600 });
      const mapped = Array.isArray(review.criteria) && review.criteria.length === input.criteria.length && input.criteria.every((criterion) => review.criteria.filter((item) => item.id === criterion.id && item.status === 'pass' && typeof item.reason === 'string' && item.reason.trim()).length === 1);
      if (review.outcome === 'pass' && mapped) { state.verifiedSnapshot = afterChecks; await this.runAdditionalSteps(state); return; }
      if (review.outcome !== 'fail') { this.finish(state, 'review', '证据或独立审查需要人工确认。'); return; }
      if (attempt === 2) { this.finish(state, 'fail', '独立审查未通过，已达到两次自动修复上限。'); return; }
      verificationFeedback = review; this.event(state, 'verification', 'failed', '独立审查未通过，退回修复。');
    }
  }
  async runAdditionalSteps(state) {
    const steps = state.input.workflow?.steps.slice(6) || [];
    while (state.workflowCursor < steps.length) {
      const step = steps[state.workflowCursor];
      if (await this.snapshot(state) !== state.verifiedSnapshot) { this.finish(state, 'review', '工作区在验证后发生变化，原证据已失效。'); return; }
      if (step.id.startsWith('gate-')) {
        state.approvalKind = 'workflow'; state.pendingStep = step; state.status = 'awaiting_approval'; this.active.delete(state.record.id);
        this.event(state, step.id, 'approval_required', `人工关卡：${step.title}；${step.description}`); return;
      }
      const group = [step];
      if (step.parallel) {
        while (steps[state.workflowCursor + group.length]?.parallel) group.push(steps[state.workflowCursor + group.length]);
      }
      const prior = (state.stepOutputs || []).map((output) => ({ id: output.id, text: output.text }));
      const results = await Promise.allSettled(group.map(async (item) => {
        const text = await this.codexStep(state, item.id, `只读执行工作流步骤，不修改文件或外部状态。\n任务：${state.input.task}\n步骤：${item.title}\n角色：${item.role}\n职责：${item.description}\n期望输出：${item.output}\n已有步骤产物：${JSON.stringify(prior)}\n验收结果：${JSON.stringify(state.verification)}\n不要提交、推送、创建 PR 或部署。`, 'read-only', item.modelId);
        if (!text.trim()) throw new Error(`步骤 ${item.id} 没有产出`);
        const file = path.join(this.dir(state.record.id), `output-${item.id}.txt`);
        fs.writeFileSync(file, text.slice(0, 20000), { mode: 0o600 });
        return { id: item.id, title: item.title, text: text.slice(0, 20000), reference: file };
      }));
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
      const outputs = results.map((result) => result.value);
      if (await this.snapshot(state) !== state.verifiedSnapshot) { this.finish(state, 'review', '附加步骤执行期间工作区发生变化，原证据已失效。'); return; }
      state.stepOutputs.push(...outputs); state.workflowCursor += group.length; this.save(state);
    }
    if (await this.snapshot(state) !== state.verifiedSnapshot) { this.finish(state, 'review', '工作区在验证后发生变化，原证据已失效。'); return; }
    this.finish(state, 'pass', '验收命令、独立审查与已配置附加步骤完成；尚未创建 PR。');
  }
  approve(id) {
    const state = this.get(id);
    if (!state || state.status !== 'awaiting_approval' || state.record.endedAt !== null || this.active.has(id)) throw new Error('该运行不在待审批状态');
    const kind = state.approvalKind || 'risk';
    state.status = 'running'; this.active.add(id);
    if (kind === 'graph-gate' || kind === 'graph-risk') {
      const step = state.pendingStep;
      this.event(state, step.id, 'approved', `人工批准：${step.title}`);
      state.approvalKind = null; state.pendingStep = null;
      if (kind === 'graph-gate') state.graphApprovedNode = step.id; else state.approvedRisk = true;
      this.save(state);
      runCanvas(this, state, { risk, planningSchema, verifierSchema }).catch((error) => this.finish(state, 'aborted', `运行异常：${error.message}`));
    } else if (kind === 'canvas' || kind === 'canvas-risk') {
      const step = state.pendingStep;
      this.event(state, step.id, 'approved', `人工批准：${step.title}`);
      state.approvalKind = null; state.pendingStep = null;
      if (kind === 'canvas') state.workflowCursor++; else state.approvedRisk = true;
      this.save(state);
      runCanvas(this, state, { risk, planningSchema, verifierSchema }).catch((error) => this.finish(state, 'aborted', `运行异常：${error.message}`));
    } else if (kind === 'workflow') {
      const step = state.pendingStep;
      this.event(state, step.id, 'approved', `人工批准：${step.title}`);
      state.workflowCursor++; state.pendingStep = null; state.approvalKind = null; this.save(state);
      this.runAdditionalSteps(state).catch((error) => this.finish(state, 'aborted', `运行异常：${error.message}`));
    } else {
      this.event(state, 'human', 'approved', '人工批准风险计划，继续执行');
      state.approvalKind = null;
      this.implement(state).catch((error) => this.finish(state, 'aborted', `运行异常：${error.message}`));
    }
    return state.record;
  }
  finish(state, outcome, message) {
    if (state.record.endedAt !== null) return;
    state.record.endedAt = new Date().toISOString(); state.record.outcome = outcome;
    if (!state.worktree && outcome === 'aborted') state.record.executed = false;
    state.record.allRequiredChecksPassed = outcome === 'pass';
    state.record.evidence = state.checks.map((item) => ({ criterion: item.id, reference: item.reference }));
    state.record.revision++; state.status = 'finished'; this.active.delete(state.record.id);
    this.event(state, 'workflow', 'finished', message); this.save(state);
  }
  updateHumanMinutes(id, value) {
    const state = this.get(id); if (!state) throw new Error('找不到运行记录');
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) throw new Error('人工时间必须是非负分钟数或 null');
    state.record.humanMinutes = value; state.record.revision++; this.event(state, 'human', 'updated', value === null ? '人工时间标为未知' : `人工时间更新为 ${value} 分钟`); return state.record;
  }
  updateReuse(id, reuse) {
    const state = this.get(id); if (!state) throw new Error('找不到运行记录');
    if (state.record.endedAt === null) throw new Error('请在运行结束后登记完整的复用情况');
    const validated = Metrics.normalizeRun({ ...state.record, reuse });
    state.record.reuse = validated.reuse; state.record.revision++;
    this.event(state, 'human', 'updated', '复用情况由使用者登记'); return state.record;
  }
}
function terminateChildren() { for (const child of childProcesses) child.kill('SIGTERM'); }
module.exports = { Runtime, validateRequest, runProcess, terminateChildren };
