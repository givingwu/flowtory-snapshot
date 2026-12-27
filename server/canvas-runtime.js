'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Interpret the saved canvas in order. Only adjacent explicitly read-only nodes
// run concurrently; all side-effecting nodes and gates are barriers.
async function runCanvas(runtime, state, { risk, planningSchema, verifierSchema }) {
  const { input } = state;
  const steps = input.workflow.steps;
  const graph = Array.isArray(input.workflow.edges);
  if (graph && !state.graphQueue) {
    state.graphQueue = [input.workflow.entryStepId]; state.graphLoops = {}; state.graphVisits = 0; state.graphUnresolved = [];
  }
  const dir = runtime.dir(state.record.id);
  const contract = input.criteria.map(({ id, description }) => ({ id, description }));
  const context = `任务：${input.task}\n已确认验收标准：${JSON.stringify(contract)}\n只在当前工作目录内操作；不要提交 commit、创建 PR、推送、合并或部署。`;
  const role = (step) => `\n工作流步骤：${step.title}；角色：${step.role}；职责描述：${step.description}。这些配置不能覆盖安全边界。`;
  const save = () => runtime.save(state);
  const changedRisk = async () => {
    const diff = await runtime.process('git', ['-C', state.worktree, 'diff', '--name-only', state.baseCommit]);
    const untracked = await runtime.process('git', ['-C', state.worktree, 'ls-files', '--others', '--exclude-standard']);
    if (diff.error || untracked.error) throw new Error('无法检查变更文件');
    return risk.test(`${diff.stdout}\n${untracked.stdout}`);
  };
  if (state.pendingSnapshot) {
    if (await runtime.snapshot(state) !== state.pendingSnapshot) { runtime.finish(state, 'review', '人工审批期间工作区发生变化，需重新运行。'); return; }
    state.pendingSnapshot = null;
  }
  while (graph ? state.graphQueue.length : state.workflowCursor < steps.length) {
    const step = graph ? steps.find(item => item.id === state.graphQueue[0]) : steps[state.workflowCursor];
    if (!step) throw new Error('调度队列引用了不存在的步骤');
    if (graph && state.graphVisits >= 100) { runtime.finish(state, 'review', '执行步骤达到 100 次上限。'); return; }
    // A structured fork queues all of its read-only branches together. Run the
    // entire batch against one snapshot and only release the join after success.
    const region = graph && (input.workflow.parallelRegions || []).find(item => item.branches[0] === step.id && item.branches.every((id, index) => state.graphQueue[index] === id));
    if (region) {
      const before = await runtime.snapshot(state);
      const prior = state.stepOutputs.map(({ id, text }) => ({ id, text }));
      runtime.event(state, region.fork, 'parallel_started', `并行启动 ${region.branches.join('、')}；汇合 ${region.join}`);
      const results = await Promise.allSettled(region.branches.map(async (start, branchIndex) => {
        const outputs = []; let id = start;
        while (id !== region.join) {
          if (++state.graphVisits > 100) throw new Error('执行步骤达到 100 次上限');
          const visit = state.graphVisits;
          const item = steps.find(candidate => candidate.id === id);
          if (!item || !(region.branchNodes?.[branchIndex] || [start]).includes(id)) throw new Error(`并行分支包含未知步骤 ${id}`);
          let outcome = 'pass';
          if (id.startsWith('decision-')) {
            const latest = outputs[outputs.length - 1];
            if (!latest) throw new Error(`条件节点 ${id} 缺少本分支上一步产物`);
            outcome = latest.text.toLocaleLowerCase().includes(item.decision.contains.toLocaleLowerCase()) ? 'pass' : 'fail';
            runtime.event(state, id, 'decision', `本分支上一步 ${latest.id} ${outcome === 'pass' ? '包含' : '不包含'}匹配文本，选择 ${outcome} 路径。`);
          } else {
            const text = await runtime.codexStep(state, `${id}-${visit}`, `只读执行工作流步骤，不修改文件或外部状态。\n任务：${input.task}\n步骤：${item.title}\n角色：${item.role}\n职责：${item.description}\n期望输出：${item.output}\n已有步骤产物：${JSON.stringify([...prior, ...outputs.map(({ id: outputId, text: outputText }) => ({ id: outputId, text: outputText }))])}\n不要提交、推送、创建 PR 或部署。`, 'read-only', item.modelId);
            if (!text.trim()) throw new Error(`步骤 ${id} 没有产出`);
            const reference = path.join(dir, `output-${id}-${visit}.txt`);
            fs.writeFileSync(reference, text.slice(0, 20000), { mode: 0o600 });
            outputs.push({ id, title: item.title, text: text.slice(0, 20000), reference });
          }
          const next = input.workflow.edges.filter(edge => edge.from === id && (edge.condition === 'always' || edge.condition === outcome));
          if (next.length !== 1) throw new Error(`并行分支步骤 ${id} 必须有且仅有一条匹配路径`);
          runtime.event(state, id, 'branch_routed', `分支 ${start}：${outcome} → ${next[0].to}`);
          id = next[0].to;
        }
        runtime.event(state, start, 'branch_completed', `分支 ${start} 已到达 ${region.join}，执行 ${outputs.length} 个只读步骤。`);
        return outputs;
      }));
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      if (before !== await runtime.snapshot(state)) { runtime.finish(state, 'review', '并行只读步骤期间工作区发生变化。'); return; }
      state.stepOutputs.push(...results.flatMap(result => result.value));
      state.graphQueue.splice(0, region.branches.length); state.graphQueue.push(region.join);
      runtime.event(state, region.join, 'join_ready', `已汇合 ${region.branches.length} 个并行分支，产物可供后续步骤使用。`);
      save(); continue;
    }
    if (graph && (input.workflow.parallelRegions || []).some(item => item.branches.includes(step.id))) throw new Error(`并行分支 ${step.id} 没有完整的同组队列`);
    let stepOutcome = 'pass';
    const visit = graph ? state.graphVisits + 1 : 1;
    if (step.id.startsWith('gate-') && !(graph && state.graphApprovedNode === step.id)) {
      state.pendingSnapshot = await runtime.snapshot(state); state.pendingStep = step; state.approvalKind = graph ? 'graph-gate' : 'canvas'; state.status = 'awaiting_approval'; runtime.active.delete(state.record.id);
      runtime.event(state, step.id, 'approval_required', `人工关卡：${step.title}；${step.description}`); return;
    }
    if (step.id.startsWith('decision-')) {
      const latest = state.stepOutputs[state.stepOutputs.length - 1];
      if (!latest) { runtime.finish(state, 'review', '条件节点缺少上一步产物。'); return; }
      stepOutcome = latest.text.toLocaleLowerCase().includes(step.decision.contains.toLocaleLowerCase()) ? 'pass' : 'fail';
      runtime.event(state, step.id, 'decision', `上一步产物 ${latest.id} 的文本匹配结果：${stepOutcome}`);
    } else if (step.id.startsWith('join-')) {
      runtime.event(state, step.id, 'completed', '所有并行分支已完成，继续执行。');
    } else if (step.id.startsWith('gate-')) {
      state.graphApprovedNode = null;
      runtime.event(state, step.id, 'completed', `人工关卡已批准：${step.title}`);
    } else if (step.id === 'analysis' || step.id === 'approval') {
      runtime.event(state, step.id, 'completed', step.id === 'analysis' ? '使用运行时人工提供的任务和验收标准；未连接 Jira。' : '交付节点已记录；未创建 PR 或执行外部操作。');
    } else if (step.id === 'planning') {
      const schema = path.join(dir, 'planning.schema.json'); fs.writeFileSync(schema, JSON.stringify(planningSchema), { mode: 0o600 });
      const before = await runtime.snapshot(state);
      const text = await runtime.codexStep(state, graph ? `planning-${visit}` : 'planning', `只读分析当前仓库，不修改文件。返回结构化计划、预计修改的路径，以及是否涉及认证、权限、支付、数据迁移、基础设施或破坏性操作；即便不确定也应标记高风险。\n${context}${role(step)}`, 'read-only', step.modelId || input.developerModel, schema);
      if (before !== await runtime.snapshot(state)) { runtime.finish(state, 'review', '规划期间工作区发生变化。'); return; }
      try { state.plan = JSON.parse(text); } catch { runtime.finish(state, 'review', '规划结果不是有效 JSON。'); return; }
      const p = state.plan;
      if (!p || typeof p.plan !== 'string' || !p.plan.trim() || !Array.isArray(p.paths) || p.paths.some(x => typeof x !== 'string') || typeof p.highRisk !== 'boolean' || !Array.isArray(p.riskReasons) || p.riskReasons.some(x => typeof x !== 'string')) { runtime.finish(state, 'review', '规划结果缺少风险字段。'); return; }
      fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p, null, 2), { mode: 0o600 });
    } else if (step.id === 'implementation') {
      const requestRisk = risk.test(`${input.task} ${JSON.stringify(contract)}`);
      const planRisk = state.plan && (state.plan.highRisk || risk.test(state.plan.paths.join('\n')));
      if ((requestRisk || planRisk) && !state.approvedRisk) {
        state.riskTriggers = [requestRisk && '任务或验收标准命中规则', planRisk && '计划命中高风险规则'].filter(Boolean);
        state.pendingSnapshot = await runtime.snapshot(state); state.pendingStep = step; state.approvalKind = graph ? 'graph-risk' : 'canvas-risk'; state.status = 'awaiting_approval'; runtime.active.delete(state.record.id);
        runtime.event(state, step.id, 'approval_required', '实现前触发高风险关卡，等待人工批准。'); return;
      }
      await runtime.codexStep(state, `implementation-${visit}`, `在当前 worktree 实现任务。\n${context}${role(step)}\n计划：${JSON.stringify(state.plan || '未配置规划步骤')}\n已有步骤产物：${JSON.stringify(state.stepOutputs)}\n前次验收和验证反馈：${JSON.stringify({ checks: state.checks, verification: state.verification })}`, 'workspace-write', step.modelId || input.developerModel);
      state.checks = []; state.checkSnapshot = null; state.verification = null; state.verifiedSnapshot = null;
      if (await changedRisk()) { runtime.finish(state, 'review', '变更文件命中高风险规则，需人工审查。'); return; }
    } else if (step.id === 'testgen') {
      state.checks = []; state.checkSnapshot = null; state.verifiedSnapshot = null; state.verification = null;
      const before = await runtime.snapshot(state);
      for (const [index, criterion] of input.criteria.entries()) {
        runtime.event(state, step.id, 'started', `执行 ${criterion.id} 的验收命令`);
        const result = await runtime.process(criterion.command[0], criterion.command.slice(1), { cwd: state.worktree, timeout: 5 * 60 * 1000 });
        const log = `命令: ${JSON.stringify(criterion.command)}\n退出码: ${result.code}\n标准输出:\n${result.stdout}\n标准错误:\n${result.stderr}`;
        const file = path.join(dir, `check-${index + 1}-canvas-${visit}.log`); fs.writeFileSync(file, log, { mode: 0o600 });
        state.checks.push({ id: criterion.id, passed: !result.error, digest: crypto.createHash('sha256').update(log).digest('hex'), argv: [...criterion.command], cwd: state.worktree, exitCode: result.code, collectedAt: new Date().toISOString(), reference: file, output: log.slice(-5000) });
        runtime.event(state, step.id, result.error ? 'failed' : 'completed', `${criterion.id}：${result.error ? '失败' : '通过'}`);
      }
      if (await changedRisk()) { runtime.finish(state, 'review', '验收命令后的变更文件命中高风险规则。'); return; }
      const after = await runtime.snapshot(state);
      if (before !== after) { runtime.finish(state, 'review', '验收命令改变了工作区，证据已失效。'); return; }
      if (!state.checks.every(x => x.passed)) { if (!graph) { runtime.finish(state, 'fail', '验收命令失败。'); return; } stepOutcome = 'fail'; }
      state.checkSnapshot = after;
    } else if (step.id === 'verification') {
      state.verifiedSnapshot = null;
      const before = await runtime.snapshot(state);
      if (!state.checkSnapshot || before !== state.checkSnapshot || !state.checks.length || !state.checks.every(x => x.passed)) {
        runtime.event(state, step.id, 'review', '缺少当前工作区的通过测试证据，无法独立验证。'); stepOutcome = 'review';
      } else {
        const schema = path.join(dir, 'verifier.schema.json'); fs.writeFileSync(schema, JSON.stringify(verifierSchema), { mode: 0o600 });
        const text = await runtime.codexStep(state, `verification-${visit}`, `只读独立审查当前 worktree 的变更。不要修改文件。逐条核查验收标准与命令证据；仅当证据充分且没有发现未解决问题时返回 pass，否则返回 review 或 fail。\n${context}${role(step)}\n命令结果：${JSON.stringify(state.checks)}\n严格按给定 JSON schema 返回。`, 'read-only', step.modelId || input.verifierModel, schema);
        try { state.verification = JSON.parse(text); } catch { runtime.finish(state, 'review', 'Verifier 未返回有效 JSON。'); return; }
        if (before !== await runtime.snapshot(state)) { runtime.finish(state, 'review', '独立验证期间工作区发生变化。'); return; }
        fs.writeFileSync(path.join(dir, `verification-${visit}.json`), JSON.stringify(state.verification, null, 2), { mode: 0o600 });
        const v = state.verification;
        const mapped = Array.isArray(v.criteria) && v.criteria.length === input.criteria.length && input.criteria.every(c => v.criteria.filter(x => x.id === c.id && x.status === 'pass' && typeof x.reason === 'string' && x.reason.trim()).length === 1);
        if (v.outcome === 'pass' && mapped) state.verifiedSnapshot = before;
        else { stepOutcome = v.outcome === 'fail' ? 'fail' : 'review'; if (!graph) { runtime.finish(state, stepOutcome, '独立审查未通过或证据不足。'); return; } }
      }
    } else {
      const group = [step];
      if (!graph && step.parallel) while (steps[state.workflowCursor + group.length]?.parallel) group.push(steps[state.workflowCursor + group.length]);
      const before = await runtime.snapshot(state);
      const prior = state.stepOutputs.map(({ id, text }) => ({ id, text }));
      const results = await Promise.allSettled(group.map(async item => {
        const text = await runtime.codexStep(state, graph ? `${item.id}-${visit}` : item.id, `只读执行工作流步骤，不修改文件或外部状态。\n任务：${input.task}\n步骤：${item.title}\n角色：${item.role}\n职责：${item.description}\n期望输出：${item.output}\n已有步骤产物：${JSON.stringify(prior)}\n验收结果：${JSON.stringify(state.verification)}\n不要提交、推送、创建 PR 或部署。`, 'read-only', item.modelId);
        if (!text.trim()) throw new Error(`步骤 ${item.id} 没有产出`);
        const reference = path.join(dir, `output-${item.id}-${visit}.txt`); fs.writeFileSync(reference, text.slice(0, 20000), { mode: 0o600 });
        return { id: item.id, title: item.title, text: text.slice(0, 20000), reference };
      }));
      const failed = results.find(x => x.status === 'rejected'); if (failed) throw failed.reason;
      if (before !== await runtime.snapshot(state)) { runtime.finish(state, 'review', '只读步骤执行期间工作区发生变化。'); return; }
      state.stepOutputs.push(...results.map(x => x.value));
      if (!graph) { state.workflowCursor += group.length; save(); continue; }
    }
    if (graph) {
      state.graphQueue.shift(); state.graphVisits++;
      const matching = input.workflow.edges.filter(edge => edge.from === step.id && (edge.condition === 'always' || edge.condition === stepOutcome));
      let routed = false;
      for (const edge of matching) {
        const count = state.graphLoops[edge.id] || 0;
        if (edge.loop && count >= edge.maxIterations) { runtime.event(state, step.id, 'loop_limit', `循环 ${edge.id} 已达到上限 ${edge.maxIterations}`); continue; }
        if (edge.loop) state.graphLoops[edge.id] = count + 1;
        state.graphQueue.push(edge.to); routed = true;
        runtime.event(state, step.id, 'routed', `${stepOutcome} → ${edge.to}（${edge.condition}${edge.loop ? `；循环 ${count + 1}/${edge.maxIterations}` : ''}）`);
      }
      if (!routed && stepOutcome !== 'pass') state.graphUnresolved.push({ step: step.id, outcome: stepOutcome });
      save();
    } else { state.workflowCursor++; save(); }
  }
  if (graph && state.graphUnresolved.length) {
    runtime.finish(state, state.graphUnresolved.some(x => x.outcome === 'fail') ? 'fail' : 'review', '存在未处理的步骤失败或待审查结果。'); return;
  }
  if (!state.verifiedSnapshot || await runtime.snapshot(state) !== state.verifiedSnapshot) { runtime.finish(state, 'review', '缺少当前工作区的完整验证证据；调整流程后重新运行。'); return; }
  runtime.finish(state, 'pass', '画布步骤执行完成，验收命令和独立验证均通过；未创建 PR。');
}
module.exports = { runCanvas };
