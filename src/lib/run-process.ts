import { artifactName, artifactType } from "@/lib/artifacts";
import type { Flow, FlowStep } from "@/lib/workflow-model";
import type { RunDetail } from "@/types";

export function runProgress(flow: Flow, detail?: RunDetail | null) {
  const completed = flow.steps.filter((step) => {
    const attempt = detail?.attempts.filter((a) => a.stepId === step.id).at(-1);
    return attempt
      ? ["succeeded", "failed", "skipped"].includes(attempt.status)
      : !!detail?.events.some((event) => event.step === step.id && event.type === "step.skipped");
  }).length;
  const gates = new Map(flow.steps.filter((step) => step.gate).map((step) => [step.id, false]));
  for (const approval of detail?.approvals || [])
    gates.set(approval.stepId.replace(/^gate-/, ""), approval.status === "approved");
  return {
    completed,
    total: flow.steps.length,
    approved: [...gates.values()].filter(Boolean).length,
    gates: gates.size,
    percent: flow.steps.length ? Math.round((completed / flow.steps.length) * 100) : 0,
  };
}
export function stepProduction(step: FlowStep, detail?: RunDetail | null, attemptId?: string) {
  const events =
    detail?.events.filter(
      (event) => event.step === step.id && (!attemptId || event.attemptId === attemptId),
    ) || [];
  const calls = events
    .filter((event) => event.type === "tool.called")
    .map((event) => event.payload as { name?: string; status?: string } | null)
    .filter((call) => call && call.status !== "failed");
  const attempts = new Set(
    detail?.attempts
      .filter((a) => a.stepId === step.id && (!attemptId || a.id === attemptId))
      .map((a) => a.id),
  );
  const artifacts =
    detail?.artifacts.filter((a) => !!a.attemptId && attempts.has(a.attemptId)) || [];
  const commands =
    events.filter((event) => ["command.completed", "check.completed"].includes(event.type)).length +
    calls.filter((call) => call?.name === "run_approved_command").length;
  const edits = calls.filter((call) => call?.name === "write_file").length;
  const formats = new Map<string, number>();
  for (const artifact of artifacts) {
    const type = artifactType(artifact);
    if (type === "command") continue;
    const extension = artifactName(artifact)
      .match(/\.([a-z0-9]+)$/i)?.[1]
      .toLowerCase();
    const format = type === "markdown" ? "md" : extension || type;
    formats.set(format, (formats.get(format) || 0) + 1);
  }
  return {
    commands:
      commands || artifacts.filter((a) => ["command", "workflow-command"].includes(a.kind)).length,
    edits,
    formats: [...formats],
  };
}

/** Select current assessment evidence; a historical failed retry must not label a later Pass. */
export function criterionEvidence(detail: RunDetail | null | undefined, criterionId: string) {
  const assessment = detail?.verification?.assessments.find((a) => a.criterionId === criterionId);
  const history = detail?.verification?.evidence.filter((e) => e.criterionId === criterionId) || [];
  const current = assessment?.evidenceIds?.length
    ? history.filter((e) => assessment.evidenceIds.includes(e.id))
    : [...new Map(history.map((e) => [e.checkId || e.criterionId, e])).values()];
  const references = new Set(current.flatMap((e) => e.artifactRefs));
  const checks = (detail?.checks || []).filter(
    (check) =>
      (check.criterionId || check.id) === criterionId &&
      (!references.size || references.has(check.reference)),
  );
  const check =
    assessment?.outcome === "fail" ? checks.find((c) => !c.passed) || checks.at(-1) : checks.at(-1);
  const artifactId = [check?.reference, ...current.flatMap((e) => e.artifactRefs)].find(
    (id) => !!id && detail?.artifacts.some((a) => a.id === id),
  );
  return { check, artifactId };
}
