'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Runtime } = require('./runtime-core.js');

test('live Codex creates a file and verifies it in a temporary worktree', { skip: process.env.FLOWCRAFT_LIVE_TEST !== '1', timeout: 240000 }, async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'flowcraft-live-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const repo = path.join(temp, 'repo'); fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]); fs.writeFileSync(path.join(repo, 'README.md'), 'Test fixture\n');
  execFileSync('git', ['-C', repo, 'add', 'README.md']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=Flowcraft Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture']);
  const runtime = new Runtime({ dataDir: path.join(temp, 'data') });
  const step = (id, title = id) => ({ id, title, role: 'Tester', model: 'codex', skills: [], description: 'Summarize the result.', output: 'summary' });
  const workflow = { schema: 'flowcraft.workflow.v1', templateId: 'live-test', name: 'Live test', steps: [step('custom-1', 'Inspect first'), step('planning'), { ...step('parallel-1', 'Inspect README'), parallel: true }, { ...step('parallel-2', 'Inspect repository'), parallel: true }, { ...step('custom-2', 'Classify inspection'), description: 'Return the word branch-ready.' }, { ...step('decision-1', 'Choose path'), decision: { contains: 'branch-ready' } }, step('custom-yes', 'Matching path'), step('custom-no', 'Alternative path'), step('custom-3', 'Second branch follow-up'), step('join-1', 'Join reports'), step('gate-1', 'Review plan'), ...['implementation', 'testgen', 'verification'].map((id) => step(id))], edges: [
    { from: 'custom-1', to: 'planning', condition: 'always' }, { from: 'planning', to: 'parallel-1', condition: 'pass' }, { from: 'planning', to: 'parallel-2', condition: 'pass' }, { from: 'parallel-1', to: 'custom-2', condition: 'pass' }, { from: 'custom-2', to: 'decision-1', condition: 'pass' }, { from: 'decision-1', to: 'custom-yes', condition: 'pass' }, { from: 'decision-1', to: 'custom-no', condition: 'fail' }, { from: 'custom-yes', to: 'join-1', condition: 'pass' }, { from: 'custom-no', to: 'join-1', condition: 'pass' }, { from: 'parallel-2', to: 'custom-3', condition: 'pass' }, { from: 'custom-3', to: 'join-1', condition: 'pass' }, { from: 'join-1', to: 'gate-1', condition: 'pass' },
    { from: 'gate-1', to: 'implementation', condition: 'pass' }, { from: 'implementation', to: 'testgen', condition: 'always' },
    { from: 'testgen', to: 'implementation', condition: 'fail', loop: true, maxIterations: 1 }, { from: 'testgen', to: 'verification', condition: 'pass' },
  ] };
  const state = runtime.start({ repoPath: repo, task: 'Create greeting.txt with the exact text HELLO and a newline.', templateId: 'live-test', workflow, criteria: [{ id: 'AC-1', description: 'greeting.txt contains HELLO followed by a newline', command: [process.execPath, '-e', 'const fs=require("node:fs");const marker=process.argv[1];if(!fs.existsSync(marker)){fs.writeFileSync(marker,"first");process.exit(1)}process.exit(fs.readFileSync("greeting.txt","utf8") === "HELLO\\n" ? 0 : 1)', path.join(temp, 'first-attempt')] }], humanMinutes: null, userId: null, reuse: null });
  while (state.record.endedAt === null) {
    if (state.status === 'awaiting_approval') runtime.approve(state.record.id); // Disposable fixture approves its own checkpoints.
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const planPath = path.join(runtime.dir(state.record.id), 'plan.json');
  const plan = fs.existsSync(planPath) ? fs.readFileSync(planPath, 'utf8') : 'no plan';
  assert.equal(state.record.outcome, 'pass', `${JSON.stringify(state.events.slice(-5))}\n${plan}`);
  assert.equal(fs.readFileSync(path.join(state.worktree, 'greeting.txt'), 'utf8'), 'HELLO\n');
  assert.equal(fs.existsSync(path.join(repo, 'greeting.txt')), false);
  assert.equal(state.record.evidence.length, 1);
  assert.equal(state.stepOutputs[0].id, 'custom-1');
  assert.ok(state.events.some((event) => event.step === 'gate-1' && event.type === 'approved'));
  assert.equal(Object.values(state.graphLoops).reduce((sum, count) => sum + count, 0), 1);
  assert.equal(state.events.filter(event => event.type === 'branch_completed').length, 2);
  assert.ok(state.events.some(event => event.step === 'decision-1' && event.type === 'decision'));
  assert.equal(state.stepOutputs.filter(item => ['custom-yes', 'custom-no'].includes(item.id)).length, 1);
  assert.ok(state.stepOutputs.some(item => item.id === 'custom-3')); 
  assert.ok(state.events.some(event => event.step === 'join-1' && event.type === 'completed'));
  const parallel = state.events.filter(event => /^parallel-[12]-\d+$/.test(event.step) && ['started', 'completed'].includes(event.type));
  assert.deepEqual(parallel.slice(0, 2).map(event => event.type), ['started', 'started']);
  assert.equal(fs.readdirSync(runtime.dir(state.record.id)).filter(name => /^check-1-canvas-\d+\.log$/.test(name)).length, 2);
});
