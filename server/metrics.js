/* Run data is supplied by an external producer; simulated runs are never accepted. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FlowcraftMetrics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const schema = 'flowcraft.runs.v1';
  const outcomes = new Set(['pass', 'review', 'fail', 'aborted']);
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  const date = (value) => text(value) && !Number.isNaN(Date.parse(value)) && /(?:Z|[+-]\d\d:\d\d)$/.test(value);

  function normalizeRun(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Run 必须是对象');
    if (input.simulated !== false) throw new Error('必须明确标记 simulated: false；模拟运行不能进入统计');
    if (!Number.isSafeInteger(input.revision) || input.revision < 1) throw new Error('revision 必须是正整数');
    for (const field of ['id', 'templateId', 'startedAt']) {
      if (!text(input[field])) throw new Error(`缺少 ${field}`);
    }
    if (!date(input.startedAt)) throw new Error('startedAt 必须是带时区的日期时间');
    if (input.endedAt !== null && !date(input.endedAt)) throw new Error('endedAt 必须是带时区的日期时间或 null');
    if (input.endedAt && Date.parse(input.endedAt) < Date.parse(input.startedAt)) throw new Error('结束时间不能早于开始时间');
    if (typeof input.executed !== 'boolean') throw new Error('executed 必须是布尔值');
    if (input.endedAt === null && input.outcome !== null) throw new Error('进行中的 Run outcome 必须是 null');
    if (input.endedAt !== null && !outcomes.has(input.outcome)) throw new Error('已结束 Run 的 outcome 必须是 pass、review、fail 或 aborted');
    if (!input.executed && (input.endedAt === null || input.outcome !== 'aborted')) throw new Error('未执行的 Run 必须是已结束的 aborted');
    if (input.humanMinutes !== null && (typeof input.humanMinutes !== 'number' || !Number.isFinite(input.humanMinutes) || input.humanMinutes < 0)) throw new Error('humanMinutes 必须是非负数或 null');
    if (!Array.isArray(input.evidence) || input.evidence.some((item) => !item || !text(item.criterion) || !text(item.reference))) throw new Error('evidence 必须是包含 criterion 和 reference 的数组');
    if (input.outcome === 'pass' && (!input.executed || input.evidence.length === 0 || input.allRequiredChecksPassed !== true)) throw new Error('pass 必须提供证据并明确 allRequiredChecksPassed: true');
    let reuse = null;
    if (input.reuse != null) {
      const value = input.reuse;
      if (!value || !text(value.copyId) || !text(value.teamId) || typeof value.externalTeam !== 'boolean' || !['none', 'used', 'unknown'].includes(value.authorAssistance)) throw new Error('reuse 需要 copyId、teamId、externalTeam 和有效的 authorAssistance');
      reuse = { copyId: value.copyId.trim(), teamId: value.teamId.trim(), externalTeam: value.externalTeam, authorAssistance: value.authorAssistance };
    }
    return {
      id: input.id.trim(), templateId: input.templateId.trim(), revision: input.revision, simulated: false,
      startedAt: input.startedAt, endedAt: input.endedAt, executed: input.executed,
      outcome: input.outcome, humanMinutes: input.humanMinutes,
      userId: text(input.userId) ? input.userId.trim() : null,
      task: text(input.task) ? input.task.trim() : null,
      projectId: text(input.projectId) ? input.projectId.trim() : null,
      projectSnapshot: input.projectSnapshot ? JSON.parse(JSON.stringify(input.projectSnapshot)) : null,
      workspaceId: text(input.workspaceId) ? input.workspaceId.trim() : null,
      workspaceName: text(input.workspaceName) ? input.workspaceName.trim() : null,
      folderName: text(input.folderName) ? input.folderName.trim() : null,
      allRequiredChecksPassed: input.allRequiredChecksPassed === true,
      evidence: input.evidence.map((item) => ({ criterion: item.criterion.trim(), reference: item.reference.trim() })), reuse,
    };
  }

  function parseBatch(batch) {
    if (!batch || batch.schema !== schema || !Array.isArray(batch.runs)) throw new Error('需要 flowcraft.runs.v1 格式的 runs 数组');
    const seen = new Set();
    return batch.runs.map((input, index) => {
      let run;
      try { run = normalizeRun(input); } catch (error) { throw new Error(`第 ${index + 1} 条记录：${error.message}`); }
      if (seen.has(run.id)) throw new Error(`重复的 Run ID：${run.id}`);
      seen.add(run.id); return run;
    });
  }

  function mergeRuns(existing, incoming) {
    const byId = new Map(existing.map((run) => [run.id, run]));
    let added = 0; let updated = 0;
    incoming.forEach((run) => {
      const previous = byId.get(run.id);
      if (previous && JSON.stringify(previous) !== JSON.stringify(run)) {
        if (run.templateId !== previous.templateId || run.startedAt !== previous.startedAt || run.revision <= previous.revision || (previous.endedAt !== null && run.endedAt === null) || (previous.executed && !run.executed)) throw new Error(`Run ID ${run.id} 的更新无效；需要更高 revision，且不能改变模板、开始时间或倒退状态`);
        byId.set(run.id, run); updated += 1;
      }
      if (!previous) { byId.set(run.id, run); added += 1; }
    });
    return { runs: [...byId.values()], added, updated };
  }

  function summarize(runs, templateId) {
    const matching = runs.filter((run) => run.templateId === templateId);
    const completed = matching.filter((run) => run.executed && run.endedAt !== null);
    const passed = completed.filter((run) => run.outcome === 'pass');
    const missingHumanTime = completed.filter((run) => run.humanMinutes === null).length;
    const humanMinutes = missingHumanTime ? null : completed.reduce((sum, run) => sum + run.humanMinutes, 0);
    const users = new Set(matching.map((run) => run.userId).filter(Boolean));
    const copies = new Map();
    matching.filter((run) => run.reuse && run.reuse.externalTeam).forEach((run) => {
      const key = JSON.stringify([run.reuse.teamId, run.reuse.copyId]);
      if (!copies.has(key)) copies.set(key, []);
      copies.get(key).push(run);
    });
    const successfulTeams = new Set();
    for (const copyRuns of copies.values()) {
      const firstPass = copyRuns.filter((run) => run.executed && run.endedAt !== null && run.outcome === 'pass')
        .sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt))[0];
      // This field is the producer's cumulative attestation for the entire adoption up to first pass.
      const priorAssistance = firstPass && copyRuns.some((run) => run.reuse.authorAssistance === 'used' && Date.parse(run.startedAt) <= Date.parse(firstPass.endedAt));
      if (firstPass && firstPass.reuse.authorAssistance === 'none' && !priorAssistance) successfulTeams.add(firstPass.reuse.teamId);
    }
    return {
      matching, completed: completed.length, passed: passed.length,
      passRate: completed.length ? passed.length / completed.length : null,
      humanMinutes, missingHumanTime,
      humanPerDelivery: passed.length && humanMinutes !== null ? humanMinutes / passed.length : null,
      users: users.size, successfulTeams: successfulTeams.size,
      reuseUnreported: matching.filter((run) => !run.reuse || run.reuse.authorAssistance === 'unknown').length,
      ongoing: matching.filter((run) => run.endedAt === null).length,
      review: completed.filter((run) => run.outcome === 'review').length,
    };
  }

  return { schema, normalizeRun, parseBatch, mergeRuns, summarize };
});
