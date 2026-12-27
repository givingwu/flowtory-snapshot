const test = require('node:test');
const assert = require('node:assert/strict');
const metrics = require('./metrics.js');

function run(id, overrides = {}) {
  return {
    id, templateId: 'template-a', revision: 1, simulated: false,
    startedAt: '2026-10-27T09:00:00+08:00', endedAt: '2026-10-27T09:30:00+08:00',
    executed: true, outcome: 'pass', humanMinutes: 10, userId: 'user-a', task: 'Task',
    allRequiredChecksPassed: true, evidence: [{ criterion: 'AC-1', reference: 'test report' }], reuse: null,
    ...overrides,
  };
}
const parse = (runs) => metrics.parseBatch({ schema: metrics.schema, runs });

test('verification and human time use the same completed executed cohort', () => {
  const data = parse([
    run('pass', { humanMinutes: 20 }),
    run('failed', { outcome: 'fail', humanMinutes: 30 }),
    run('review', { outcome: 'review', humanMinutes: 10 }),
    run('cancelled', { executed: false, outcome: 'aborted', humanMinutes: 99 }),
    run('ongoing', { endedAt: null, outcome: null, humanMinutes: 99 }),
    run('other', { templateId: 'template-b', humanMinutes: 99 }),
  ]);
  const result = metrics.summarize(data, 'template-a');
  assert.equal(result.completed, 3);
  assert.equal(result.passed, 1);
  assert.equal(result.passRate, 1 / 3);
  assert.equal(result.humanPerDelivery, 60);
  assert.equal(result.ongoing, 1);
});

test('missing human time and zero passes remain unavailable', () => {
  assert.equal(metrics.summarize(parse([run('a', { humanMinutes: null })]), 'template-a').humanPerDelivery, null);
  const noPass = metrics.summarize(parse([run('b', { outcome: 'fail' })]), 'template-a');
  assert.equal(noPass.passRate, 0);
  assert.equal(noPass.humanPerDelivery, null);
  assert.equal(metrics.summarize([], 'template-a').passRate, null);
});

test('only the first verified run of an external copy with no author assistance counts once per team', () => {
  const reuse = { copyId: 'copy-1', teamId: 'team-1', externalTeam: true, authorAssistance: 'none' };
  const data = parse([
    run('first', { reuse }),
    run('again', { reuse, endedAt: '2026-10-27T10:00:00+08:00' }),
    run('another-copy', { reuse: { ...reuse, copyId: 'copy-2' } }),
    run('assisted', { reuse: { ...reuse, copyId: 'copy-3', teamId: 'team-2', authorAssistance: 'used' } }),
    run('unknown', { reuse: { ...reuse, copyId: 'copy-4', teamId: 'team-3', authorAssistance: 'unknown' } }),
    run('own-team', { reuse: { ...reuse, copyId: 'copy-5', teamId: 'team-4', externalTeam: false } }),
    run('prior-help', { outcome: 'fail', reuse: { ...reuse, copyId: 'copy-6', teamId: 'team-5', authorAssistance: 'used' }, endedAt: '2026-10-27T09:10:00+08:00' }),
    run('contradiction', { reuse: { ...reuse, copyId: 'copy-6', teamId: 'team-5', authorAssistance: 'none' } }),
  ]);
  assert.equal(metrics.summarize(data, 'template-a').successfulTeams, 1);
});

test('rejects simulated or unsupported pass claims and duplicate IDs', () => {
  assert.throws(() => parse([run('a', { simulated: true })]), /模拟/);
  assert.throws(() => parse([run('a', { evidence: [] })]), /证据/);
  assert.throws(() => parse([run('a', { allRequiredChecksPassed: false })]), /证据/);
  assert.throws(() => parse([run('a'), run('a')]), /重复/);
});

test('imports are idempotent and updates require a higher revision without state regression', () => {
  const initial = parse([run('a', { endedAt: null, outcome: null })]);
  assert.equal(metrics.mergeRuns(initial, initial).added, 0);
  const final = parse([run('a', { revision: 2 })]);
  const merged = metrics.mergeRuns(initial, final);
  assert.equal(merged.updated, 1);
  assert.equal(merged.runs[0].outcome, 'pass');
  assert.throws(() => metrics.mergeRuns(merged.runs, initial), /更新无效/);
  assert.throws(() => metrics.mergeRuns(final, parse([run('a', { revision: 2, humanMinutes: 12 })])), /更新无效/);
});
