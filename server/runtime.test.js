'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Runtime, runProcess, validateRequest } = require('./runtime-core.js');
const Metrics = require('./metrics.js');

function setup(t, options = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'flowcraft-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const repo = path.join(temp, 'repo'); fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  fs.writeFileSync(path.join(repo, 'README.md'), 'baseline\n');
  execFileSync('git', ['-C', repo, 'add', 'README.md']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=Flowcraft Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture']);
  let implementations = 0; let verifications = 0; let extraActive = 0; let maxExtraActive = 0;
  const invoked = [];
  async function fakeProcess(binary, args, opts) {
    if (binary !== 'codex-test') return runProcess(binary, args, opts);
    invoked.push(args);
    const stage = opts.stdin.startsWith('只读分析') ? 'planning' : opts.stdin.startsWith('只读独立审查') ? 'verification' : opts.stdin.startsWith('只读执行工作流步骤') ? 'extra' : 'implementation';
    if (stage === 'implementation') {
      implementations++;
      if (!options.neverFix && implementations > (options.failFirst ? 1 : 0)) fs.writeFileSync(path.join(opts.cwd, 'result.txt'), 'done');
    }
    if (stage === 'verification') verifications++;
    if (stage === 'extra') { extraActive++; maxExtraActive = Math.max(maxExtraActive, extraActive); await new Promise((resolve) => setTimeout(resolve, 40)); extraActive--; }
    const verdict = options.verifierFailFirst && verifications === 1 ? 'fail' : options.verdict || 'pass';
    const value = stage === 'planning' ? JSON.stringify({ plan: 'Implement a small text file.', paths: ['result.txt'], highRisk: Boolean(options.risky), riskReasons: options.risky ? ['payment'] : [] }) : stage === 'verification' ? JSON.stringify({ outcome: verdict, criteria: [{ id: 'AC-1', status: verdict, reason: 'checked' }] }) : stage === 'extra' ? `Readonly result: ${opts.stdin}` : 'Implemented.';
    if (options.failCodex && stage === 'planning') return { code: 1, stdout: '', stderr: 'auth unavailable', error: true };
    opts.onStdout(`${JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: value } })}\n${JSON.stringify({ type: 'turn.completed' })}\n`);
    return { code: 0, stdout: '', stderr: '', error: false };
  }
  const runtime = new Runtime({ dataDir: path.join(temp, 'data'), codex: 'codex-test', runProcess: fakeProcess });
  const input = { repoPath: repo, task: 'Create a text file', templateId: 'jira-to-verified-pr', criteria: [{ id: 'AC-1', description: 'File exists', command: [process.execPath, '-e', 'process.exit(require("node:fs").existsSync("result.txt") ? 0 : 1)'] }], humanMinutes: null, userId: 'tester', reuse: null };
  return { runtime, input, repo, invoked, implementations: () => implementations, maxExtraActive: () => maxExtraActive };
}

async function wait(state, allowApproval = false) {
  const deadline = Date.now() + 10000;
  while (state.record.endedAt === null && !(allowApproval && state.status === 'awaiting_approval') && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(state.record.endedAt !== null || (allowApproval && state.status === 'awaiting_approval'), 'run did not finish');
}

test('real workflow collects command evidence in an isolated worktree and aggregates the record', async (t) => {
  const { runtime, input, repo, invoked } = setup(t);
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.equal(state.record.evidence.length, 1);
  assert.match(fs.readFileSync(state.record.evidence[0].reference, 'utf8'), /退出码: 0/);
  assert.equal(fs.existsSync(path.join(repo, 'result.txt')), false);
  assert.ok(fs.existsSync(path.join(state.worktree, 'result.txt')));
  assert.equal(invoked.length, 3);
  assert.ok(invoked[0].includes('read-only'));
  assert.ok(invoked[1].includes('workspace-write'));
  assert.ok(invoked[2].includes('read-only'));
  const result = Metrics.summarize(runtime.list(), input.templateId);
  assert.equal(result.passRate, 1); assert.equal(result.humanPerDelivery, null);
  runtime.updateHumanMinutes(state.record.id, 12);
  assert.equal(Metrics.summarize(runtime.list(), input.templateId).humanPerDelivery, 12);
  const restored = new Runtime({ dataDir: runtime.dataDir, codex: 'codex-test' });
  assert.equal(restored.list()[0].humanMinutes, 12);
});

function sampleWorkflow(extra = []) {
  const step = (id, role = 'Developer', parallel = false) => ({ id, title: id, role, model: 'codex', skills: [], description: `instruction ${id}`, output: 'report', parallel });
  return { schema: 'flowcraft.workflow.v1', templateId: 'sample', name: 'Sample', steps: ['analysis', 'planning', 'implementation', 'testgen', 'verification', 'approval'].map((id) => step(id)).concat(extra) };
}

test('canvas snapshot drives extra read-only steps and a persisted human gate', async (t) => {
  const { runtime, input, invoked } = setup(t);
  const extra = [
    { id: 'custom-1', title: 'Summary', role: 'Analyst', model: 'codex', skills: [], description: 'Summarize changes', output: 'summary' },
    { id: 'gate-1', title: 'Review output', role: 'Human Approver', model: 'codex', skills: ['approval-gate'], description: 'Review before completion', output: 'decision' },
  ];
  input.workflow = sampleWorkflow(extra);
  input.workflow.steps[2].modelId = 'test-developer';
  input.workflow.steps[4].modelId = 'test-reviewer';
  const state = runtime.start(input);
  input.workflow.steps[6].title = 'Changed later';
  await wait(state, true);
  assert.equal(state.status, 'awaiting_approval');
  assert.equal(state.pendingStep.id, 'gate-1');
  assert.equal(state.stepOutputs[0].title, 'Summary');
  assert.ok(invoked.at(-1).includes('read-only'));
  assert.ok(invoked[1].includes('test-developer'));
  assert.ok(invoked[2].includes('test-reviewer'));
  const restored = new Runtime({ dataDir: runtime.dataDir, codex: 'codex-test', runProcess: runtime.process });
  const pending = restored.get(state.record.id);
  restored.approve(pending.record.id); await wait(pending);
  assert.equal(pending.record.outcome, 'pass');
  assert.ok(pending.events.some((event) => event.step === 'gate-1' && event.type === 'approved'));
});

test('canvas compiler rejects unsupported models, skills and duplicate ids before execution', (t) => {
  const { runtime, input } = setup(t);
  input.workflow = sampleWorkflow(); input.workflow.steps[1].model = 'glm';
  assert.throws(() => runtime.start(input), /供应商尚未接入/);
  input.workflow.steps[1].model = 'codex'; input.workflow.steps[1].skills = ['unknown'];
  assert.throws(() => runtime.start(input), /尚未接入的 Skill/);
  input.workflow = sampleWorkflow(); input.workflow.steps[5].id = 'analysis';
  assert.throws(() => runtime.start(input), /不能重复/);
  assert.equal(runtime.list().length, 0);
});

test('adjacent parallel canvas steps run concurrently with read-only access', async (t) => {
  const fixture = setup(t);
  const make = (id) => ({ id, title: id, role: 'Analyst', model: 'codex', skills: [], description: 'inspect', output: 'report', parallel: true });
  fixture.input.workflow = sampleWorkflow([make('parallel-1'), make('parallel-2')]);
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.equal(fixture.maxExtraActive(), 2);
  assert.deepEqual(state.stepOutputs.map((item) => item.id), ['parallel-1', 'parallel-2']);
  assert.ok(fixture.invoked.slice(-2).every((args) => args.includes('read-only')));
});

test('a changed worktree while awaiting a workflow gate cannot pass', async (t) => {
  const { runtime, input } = setup(t);
  input.workflow = sampleWorkflow([{ id: 'gate-1', title: 'Check', role: 'Human', skills: [], model: 'codex' }]);
  const state = runtime.start(input); await wait(state, true);
  fs.writeFileSync(path.join(state.worktree, 'result.txt'), 'changed');
  runtime.approve(state.record.id); await wait(state);
  assert.equal(state.record.outcome, 'review');
});

test('changing verified files makes the current result review while preserving history', async (t) => {
  const { runtime, input } = setup(t);
  const state = runtime.start(input); await wait(state);
  assert.equal((await runtime.evidenceView(state)).freshness, 'current');
  fs.writeFileSync(path.join(state.worktree, 'result.txt'), 'changed');
  const view = await runtime.evidenceView(state);
  assert.equal(view.freshness, 'changed');
  assert.equal(view.record.outcome, 'review');
  assert.equal(state.record.outcome, 'pass');
  assert.equal(Metrics.summarize([view.record], input.templateId).passRate, 0);
});

test('a validation command that modifies the worktree cannot produce a pass', async (t) => {
  const { runtime, input } = setup(t);
  input.criteria[0].command = [process.execPath, '-e', 'require("node:fs").writeFileSync("result.txt", "changed")'];
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'review');
  assert.equal(state.verifiedSnapshot, null);
  assert.match(state.events.at(-1).message, /改变了工作区/);
});

test('test failures retry twice at most and keep failure evidence', async (t) => {
  const fixture = setup(t, { neverFix: true });
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'fail'); assert.equal(fixture.implementations(), 3);
  assert.match(fs.readFileSync(state.record.evidence[0].reference, 'utf8'), /退出码: 1/);
});

test('a failed check can be fixed on the first retry', async (t) => {
  const fixture = setup(t, { failFirst: true });
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass'); assert.equal(fixture.implementations(), 2);
});

test('independent verification failure is sent back for repair', async (t) => {
  const fixture = setup(t, { verifierFailFirst: true });
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass'); assert.equal(fixture.implementations(), 2);
  assert.ok(fs.existsSync(path.join(fixture.runtime.dir(state.record.id), 'verification-1.json')));
  assert.ok(fs.existsSync(path.join(fixture.runtime.dir(state.record.id), 'verification-2.json')));
});

test('high-risk plans pause and Codex errors never become pass', async (t) => {
  const risky = setup(t, { risky: true }); const a = risky.runtime.start(risky.input); await wait(a, true);
  assert.equal(a.status, 'awaiting_approval'); assert.equal(risky.implementations(), 0);
  risky.runtime.approve(a.record.id); await wait(a); assert.equal(a.record.outcome, 'pass');
  const broken = setup(t, { failCodex: true }); const b = broken.runtime.start(broken.input); await wait(b);
  assert.equal(b.record.outcome, 'aborted'); assert.equal(b.record.allRequiredChecksPassed, false);
});

test('reuse requires an explicit declaration after a run ends', async (t) => {
  const fixture = setup(t); const state = fixture.runtime.start(fixture.input);
  assert.throws(() => fixture.runtime.updateReuse(state.record.id, null), /运行结束后/);
  await wait(state);
  fixture.runtime.updateReuse(state.record.id, { copyId: 'copy-1', teamId: 'team-1', externalTeam: true, authorAssistance: 'none' });
  assert.equal(Metrics.summarize(fixture.runtime.list(), fixture.input.templateId).successfulTeams, 1);
});

test('approval wait survives restart and remains excluded from completed metrics', async (t) => {
  const fixture = setup(t, { risky: true });
  const state = fixture.runtime.start(fixture.input); await wait(state, true);
  const restored = new Runtime({ dataDir: fixture.runtime.dataDir, codex: 'codex-test', runProcess: fixture.runtime.process });
  const pending = restored.get(state.record.id);
  assert.equal(pending.status, 'awaiting_approval');
  assert.equal(Metrics.summarize(restored.list(), fixture.input.templateId).completed, 0);
  restored.approve(pending.record.id); await wait(pending);
  assert.equal(pending.record.outcome, 'pass');
});

test('rejects invalid commands and unsafe path assumptions', () => {
  assert.throws(() => validateRequest({ repoPath: 'relative', task: 't', templateId: 'x', criteria: [], humanMinutes: null }), /绝对路径/);
  assert.throws(() => validateRequest({ repoPath: '/tmp/repo', task: 't', templateId: 'x', criteria: [{ id: 'a', description: 'd', command: 'npm test' }], humanMinutes: null }), /命令参数数组/);
});


test('canvas order drives execution and custom output is available to implementation', async (t) => {
  const { runtime, input, invoked } = setup(t);
  const custom = { id: 'custom-1', title: 'Investigate', role: 'Analyst', model: 'codex', skills: [], description: 'Find cause' };
  const workflow = sampleWorkflow([custom]);
  workflow.steps = [workflow.steps[6], workflow.steps[1], workflow.steps[2], workflow.steps[3], workflow.steps[4]];
  input.workflow = workflow;
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.deepEqual(invoked.map((args) => args.includes('workspace-write') ? 'write' : 'read'), ['read', 'read', 'write', 'read']);
  assert.deepEqual(state.stepOutputs.map((x) => x.id), ['custom-1']);
  assert.ok(state.events.findIndex((e) => e.step === 'custom-1') < state.events.findIndex((e) => e.step === 'planning'));
});

test('verification before tests cannot silently pass even if later tests succeed', async (t) => {
  const { runtime, input } = setup(t);
  const workflow = sampleWorkflow();
  workflow.steps = [workflow.steps[2], workflow.steps[4], workflow.steps[3]];
  input.workflow = workflow;
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'review');
  assert.ok(state.events.some((e) => e.step === 'verification' && e.type === 'review'));
});

test('a gate can pause before implementation and resume after a restart', async (t) => {
  const { runtime, input, implementations } = setup(t);
  const workflow = sampleWorkflow();
  workflow.steps = [{ id: 'gate-early', title: 'Approve', role: 'Human', model: 'codex', skills: [] }, workflow.steps[2], workflow.steps[3], workflow.steps[4]];
  input.workflow = workflow;
  const state = runtime.start(input); await wait(state, true);
  assert.equal(implementations(), 0);
  const restored = new Runtime({ dataDir: runtime.dataDir, codex: 'codex-test', runProcess: runtime.process });
  const pending = restored.get(state.record.id); restored.approve(state.record.id); await wait(pending);
  assert.equal(pending.record.outcome, 'pass');
});

test('verification before later implementation cannot pass on stale evidence', async (t) => {
  const { runtime, input } = setup(t);
  const workflow = sampleWorkflow();
  // Read-only tests and verification of the committed baseline precede an edit.
  input.criteria[0].command = [process.execPath, '-e', 'process.exit(0)'];
  workflow.steps = [workflow.steps[3], workflow.steps[4], workflow.steps[2]];
  input.workflow = workflow;
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'review');
});

test('graph routes failed tests through a bounded repair loop and keeps each check log', async (t) => {
  const { runtime, input, implementations } = setup(t, { failFirst: true });
  const workflow = sampleWorkflow();
  workflow.steps = [workflow.steps[2], workflow.steps[3], workflow.steps[4]];
  workflow.edges = [
    { from: 'implementation', to: 'testgen', condition: 'always' },
    { from: 'testgen', to: 'implementation', condition: 'fail', loop: true, maxIterations: 2 },
    { from: 'testgen', to: 'verification', condition: 'pass' },
  ];
  input.workflow = workflow;
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'pass'); assert.equal(implementations(), 2);
  assert.equal(state.graphLoops['edge-2'], 1);
  assert.ok(state.events.some(e => e.type === 'routed' && e.message.includes('循环 1/2')));
  assert.equal(fs.readdirSync(runtime.dir(state.record.id)).filter(x => /^check-1-canvas-\d+\.log$/.test(x)).length, 2);
});

test('exhausted loop with failed tests cannot pass', async (t) => {
  const { runtime, input, implementations } = setup(t, { neverFix: true });
  const workflow = sampleWorkflow(); workflow.steps = [workflow.steps[2], workflow.steps[3]];
  workflow.edges = [{ from: 'implementation', to: 'testgen', condition: 'always' }, { from: 'testgen', to: 'implementation', condition: 'fail', loop: true, maxIterations: 1 }];
  input.workflow = workflow; const state = runtime.start(input); await wait(state);
  assert.equal(implementations(), 2); assert.equal(state.record.outcome, 'fail');
  assert.ok(state.events.some(e => e.type === 'loop_limit'));
});

test('graph rejects missing endpoints, ordinary cycles and unbounded loops', (t) => {
  const { input } = setup(t); const workflow = sampleWorkflow(); workflow.steps = workflow.steps.slice(0, 2); input.workflow = workflow;
  workflow.edges = [{ from: 'analysis', to: 'missing', condition: 'always' }]; assert.throws(() => validateRequest(input), /不存在/);
  workflow.edges = [{ from: 'analysis', to: 'planning', condition: 'always' }, { from: 'planning', to: 'analysis', condition: 'always' }]; assert.throws(() => validateRequest(input), /起点|循环/);
  workflow.edges[1].loop = true; assert.throws(() => validateRequest(input), /循环次数/);
});

test('graph gate resumes the same queue after restart', async (t) => {
  const { runtime, input } = setup(t);
  const workflow = sampleWorkflow(); workflow.steps = [workflow.steps[2], { id: 'gate-1', title: 'Approve', role: 'Human', skills: [] }, workflow.steps[3], workflow.steps[4]];
  workflow.edges = [{ from: 'implementation', to: 'gate-1', condition: 'always' }, { from: 'gate-1', to: 'testgen', condition: 'pass' }, { from: 'testgen', to: 'verification', condition: 'pass' }];
  input.workflow = workflow; const state = runtime.start(input); await wait(state, true);
  const restored = new Runtime({ dataDir: runtime.dataDir, codex: 'codex-test', runProcess: runtime.process });
  const pending = restored.get(state.record.id); restored.approve(pending.record.id); await wait(pending);
  assert.equal(pending.record.outcome, 'pass'); assert.ok(pending.events.some(e => e.step === 'gate-1' && e.type === 'approved'));
});

test('a later inconclusive verification invalidates an earlier pass', async (t) => {
  const fixture = setup(t);
  const realProcess = fixture.runtime.process; let reviews = 0;
  fixture.runtime.process = async (binary, args, opts) => {
    if (binary === 'codex-test' && opts.stdin.startsWith('只读独立审查') && ++reviews === 2) {
      opts.onStdout(`${JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ outcome: 'review', criteria: [{ id: 'AC-1', status: 'review', reason: 'uncertain' }] }) } })}\n${JSON.stringify({ type: 'turn.completed' })}\n`);
      return { code: 0, stdout: '', stderr: '', error: false };
    }
    return realProcess(binary, args, opts);
  };
  const workflow = sampleWorkflow(); workflow.steps = [workflow.steps[2], workflow.steps[3], workflow.steps[4], { id: 'custom-1', title: 'Observe', role: 'Analyst', skills: [] }];
  workflow.edges = [{ from: 'implementation', to: 'testgen', condition: 'always' }, { from: 'testgen', to: 'verification', condition: 'pass' }, { from: 'verification', to: 'verification', condition: 'pass', loop: true, maxIterations: 1 }, { from: 'verification', to: 'custom-1', condition: 'review' }];
  fixture.input.workflow = workflow; const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(reviews, 2); assert.equal(state.record.outcome, 'review'); assert.equal(state.verifiedSnapshot, null);
});

test('multiple graph links execute in order and a shared target runs on each arrival', async (t) => {
  const { runtime, input } = setup(t);
  const workflow = sampleWorkflow();
  const custom = id => ({ id, title: id, role: 'Analyst', model: 'codex', skills: [] });
  workflow.steps = [workflow.steps[2], custom('custom-1'), custom('custom-2'), workflow.steps[3], workflow.steps[4]];
  workflow.edges = [
    { from: 'implementation', to: 'custom-1', condition: 'pass' }, { from: 'implementation', to: 'custom-2', condition: 'pass' },
    { from: 'custom-1', to: 'testgen', condition: 'pass' }, { from: 'custom-2', to: 'testgen', condition: 'pass' },
    { from: 'testgen', to: 'verification', condition: 'pass' },
  ];
  input.workflow = workflow; const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.deepEqual(state.stepOutputs.map(x => x.id), ['custom-1', 'custom-2']);
  assert.equal(state.events.filter(e => e.step === 'testgen' && e.type === 'started').length, 2);
});

test('graph runs read-only branches concurrently and joins once before testing', async (t) => {
  const fixture = setup(t); const workflow = sampleWorkflow();
  const branch = (id) => ({ id, title: id, role: 'Analyst', model: 'codex', skills: [], parallel: true });
  workflow.steps = [workflow.steps[2], branch('parallel-1'), branch('parallel-2'), { id: 'join-1', title: 'Join', role: 'Analyst', skills: [] }, workflow.steps[3], workflow.steps[4]];
  workflow.edges = [
    { from: 'implementation', to: 'parallel-1', condition: 'pass' }, { from: 'implementation', to: 'parallel-2', condition: 'pass' },
    { from: 'parallel-1', to: 'join-1', condition: 'pass' }, { from: 'parallel-2', to: 'join-1', condition: 'pass' },
    { from: 'join-1', to: 'testgen', condition: 'pass' }, { from: 'testgen', to: 'verification', condition: 'pass' },
  ];
  fixture.input.workflow = workflow; const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass'); assert.equal(fixture.maxExtraActive(), 2);
  assert.deepEqual(state.stepOutputs.map(x => x.id), ['parallel-1', 'parallel-2']);
  assert.equal(state.events.filter(e => e.step === 'join-1' && e.type === 'completed').length, 1);
  assert.ok(state.events.findIndex(e => e.step === 'join-1' && e.type === 'join_ready') < state.events.findIndex(e => e.step === 'testgen' && e.type === 'started'));
});

test('join rejects partial or unsafe parallel branches at compilation', (t) => {
  const { input } = setup(t); const workflow = sampleWorkflow();
  workflow.steps = [workflow.steps[2], { id: 'parallel-1', title: 'A', role: 'Analyst', skills: [], parallel: true }, { id: 'join-1', title: 'Join', role: 'Analyst', skills: [] }];
  workflow.edges = [{ from: 'implementation', to: 'parallel-1', condition: 'pass' }, { from: 'parallel-1', to: 'join-1', condition: 'pass' }];
  input.workflow = workflow; assert.throws(() => validateRequest(input), /至少两个/);
});

test('failed parallel process aborts without releasing the join', async (t) => {
  const fixture = setup(t); const original = fixture.runtime.process;
  fixture.runtime.process = async (binary, args, opts) => {
    if (binary === 'codex-test' && opts.stdin.startsWith('只读执行工作流步骤') && opts.stdin.includes('步骤：parallel-1')) return { code: 1, stdout: '', stderr: 'fixture failure', error: true };
    return original(binary, args, opts);
  };
  const workflow = sampleWorkflow(); const branch = id => ({ id, title: id, role: 'Analyst', model: 'codex', skills: [], parallel: true });
  workflow.steps = [workflow.steps[2], branch('parallel-1'), branch('parallel-2'), { id: 'join-1', title: 'Join', role: 'Analyst', skills: [] }, workflow.steps[3]];
  workflow.edges = [{ from: 'implementation', to: 'parallel-1', condition: 'pass' }, { from: 'implementation', to: 'parallel-2', condition: 'pass' }, { from: 'parallel-1', to: 'join-1', condition: 'pass' }, { from: 'parallel-2', to: 'join-1', condition: 'pass' }, { from: 'join-1', to: 'testgen', condition: 'pass' }];
  fixture.input.workflow = workflow; const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'aborted'); assert.equal(state.events.some(e => e.step === 'join-1' && e.type === 'completed'), false);
});

function multiStepParallelWorkflow(needle = 'branch-alpha') {
  const workflow = sampleWorkflow();
  const ro = (id, description = id) => ({ id, title: id, role: 'Analyst', model: 'codex', skills: [], description, parallel: id.startsWith('parallel-') });
  workflow.steps = [workflow.steps[2], ro('parallel-a'), ro('custom-a', 'branch-alpha'), { ...ro('decision-a'), decision: { contains: needle } }, ro('custom-yes'), ro('custom-no'), ro('parallel-b'), ro('custom-b'), ro('join-x'), workflow.steps[3], workflow.steps[4]];
  workflow.edges = [
    { from: 'implementation', to: 'parallel-a', condition: 'pass' }, { from: 'implementation', to: 'parallel-b', condition: 'pass' },
    { from: 'parallel-a', to: 'custom-a', condition: 'pass' }, { from: 'custom-a', to: 'decision-a', condition: 'pass' },
    { from: 'decision-a', to: 'custom-yes', condition: 'pass' }, { from: 'decision-a', to: 'custom-no', condition: 'fail' },
    { from: 'custom-yes', to: 'join-x', condition: 'pass' }, { from: 'custom-no', to: 'join-x', condition: 'pass' },
    { from: 'parallel-b', to: 'custom-b', condition: 'pass' }, { from: 'custom-b', to: 'join-x', condition: 'pass' },
    { from: 'join-x', to: 'testgen', condition: 'pass' }, { from: 'testgen', to: 'verification', condition: 'pass' },
  ]; return workflow;
}

test('multi-step branches select their own path, isolate intermediate outputs and join once', async (t) => {
  const fixture = setup(t); fixture.input.workflow = multiStepParallelWorkflow();
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass'); assert.equal(fixture.maxExtraActive(), 2);
  const ids = state.stepOutputs.map(output => output.id);
  assert.deepEqual(ids, ['parallel-a', 'custom-a', 'custom-yes', 'parallel-b', 'custom-b']);
  assert.match(state.stepOutputs.find(output => output.id === 'custom-yes').text, /branch-alpha/);
  assert.doesNotMatch(state.stepOutputs.find(output => output.id === 'custom-yes').text, /custom-b/);
  assert.equal(state.events.filter(event => event.step === 'join-x' && event.type === 'completed').length, 1);
  assert.ok(state.events.some(event => event.step === 'decision-a' && event.type === 'decision' && event.message.includes('pass')));
  assert.ok(state.events.findIndex(event => event.step === 'parallel-b' && event.type === 'branch_completed') < state.events.findIndex(event => event.step === 'join-x' && event.type === 'completed'));
});

test('parallel condition selects the alternative path without treating the predicate as a failed run', async (t) => {
  const fixture = setup(t); fixture.input.workflow = multiStepParallelWorkflow('unmatched-sentinel');
  const state = fixture.runtime.start(fixture.input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.ok(state.stepOutputs.some(output => output.id === 'custom-no'));
  assert.ok(!state.stepOutputs.some(output => output.id === 'custom-yes'));
  assert.ok(state.events.some(event => event.step === 'decision-a' && event.type === 'decision' && event.message.includes('fail')));
});

test('parallel regions reject loops and cross-branch links before starting', (t) => {
  const fixture = setup(t); fixture.input.workflow = multiStepParallelWorkflow();
  fixture.input.workflow.edges.push({ from: 'custom-a', to: 'parallel-a', condition: 'pass', loop: true, maxIterations: 2 });
  assert.throws(() => validateRequest(fixture.input), /分支内不支持循环/);
  fixture.input.workflow = multiStepParallelWorkflow();
  fixture.input.workflow.edges.push({ from: 'custom-b', to: 'custom-a', condition: 'pass' });
  assert.throws(() => validateRequest(fixture.input), /分支/);
});

test('run stores selected workspace and folder context with its repository', async (t) => {
  const { runtime, input, repo } = setup(t);
  input.workspaceId = 'workspace-example'; input.workspaceName = '产品工程组'; input.folderName = '后端';
  const state = runtime.start(input); await wait(state);
  assert.equal(state.record.outcome, 'pass');
  assert.equal(state.input.repoPath, repo);
  assert.equal(state.record.workspaceId, 'workspace-example');
  assert.equal(state.record.workspaceName, '产品工程组');
  assert.equal(state.record.folderName, '后端');
});
