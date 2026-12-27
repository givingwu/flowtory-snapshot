import { randomUUID } from "node:crypto";
import { Step, type StepDef, terminals, type WorkflowDef } from "../../shared/contracts.mts";
import { AdoptRunInput, type MethodPreview, RunMethodPreview } from "../../shared/run-method.mts";
import { FlowSchema, type FlowStep, StoreSchema } from "../../shared/studio.mts";
import { compileWorkflow, digest } from "../domain/compiler.mts";
import type { Storage } from "../storage/store.mts";

const operations: Record<StepDef["type"], FlowStep["operation"]> = {
  "ai.analysis": "analysis",
  "ai.implementation": "implementation",
  "ai.verification": "verification",
  "command.check": "testgen",
  "command.run": "command",
  "human.approval": "approval",
  "artifact.summary": "summary",
  "mcp.call": "mcp",
  "skill.run": "skill",
  "remote.job": "ci",
  "deployment.apply": "deploy",
  "release.apply": "release",
  "observation.check": "observe",
  "control.branch": "branch",
  "control.repeat": "repeat",
  "control.parallel": "parallel-analysis",
};
export function methodStep(step: StepDef): FlowStep {
  return {
    id: step.id,
    name: step.title,
    agentId: step.agentId || "",
    operation: operations[step.type],
    description: String(step.config.prompt || step.config.reason || ""),
    produces: step.type,
    inputs: [...step.dependsOn],
    budget: step.timeoutMinutes || 1,
    gate: step.type === "human.approval",
    parallel: step.config.parallel === true,
    conditionMapped: step.type === "command.check",
    config: structuredClone(step.config),
  };
}

/** The executed path is a durable engine ledger, not an LLM summary or a client-supplied patch. */
export function previewRunMethod(storage: Storage, runId: string): MethodPreview {
  const state = storage.get(runId);
  if (!state || !terminals.has(state.status) || !state.endedAt)
    throw Error("Only a finished run can become a method");
  const studio = storage.setting("studio");
  if (!studio) throw Error("Workspace state is unavailable");
  const source = state.input.workflow;
  const changes: MethodPreview["changes"] = [];
  const executed: StepDef[] = [];
  const seen = new Map<string, number>();
  const latest = new Map<string, string>();
  const represented = new Set<string>();
  const usedApprovals = new Set<string>();
  const ledger = state.events.filter((event) => event.type === "path.recorded");
  if (!ledger.length)
    throw Error("This historical run has no exact execution ledger; no steps can be inferred");
  const refs = (
    attemptId: string | undefined,
    seq: number,
    artifactIds: string[] = [],
    approvalIds: string[] = [],
  ) => ({ attemptIds: attemptId ? [attemptId] : [], eventSeqs: [seq], artifactIds, approvalIds });
  for (const event of ledger) {
    const payload = event.payload as
      | { definition?: unknown; artifactIds?: string[]; approvalIds?: string[] }
      | undefined;
    const definition = Step.parse(payload?.definition);
    const attempt = state.attempts.find((a) => a.id === event.attemptId);
    if (!attempt) throw Error("Execution ledger attempt is missing");
    const artifacts = (payload?.artifactIds || []).map((id) => {
      const artifact = state.artifacts.find((a) => a.id === id && attempt.outputRefs.includes(id));
      if (!artifact) throw Error("Execution evidence identity is missing");
      storage.readArtifact(artifact);
      return artifact.id;
    });
    const before = source.steps.find((s) => s.id === definition.id);
    represented.add(definition.id);
    // Control decisions are already resolved in this linear path; never reintroduce a jump.
    if (["control.branch", "control.repeat"].includes(definition.type)) continue;
    for (const approval of state.approvals.filter(
      (a) =>
        (a.attemptId === attempt.id || payload?.approvalIds?.includes(a.id)) &&
        a.status === "approved" &&
        !usedApprovals.has(a.id),
    )) {
      const approvalEvent = state.events.find(
        (e) =>
          e.type === "approval.requested" &&
          (e.payload as { approvalId?: string })?.approvalId === approval.id,
      );
      if (!approvalEvent || approvalEvent.seq > event.seq) continue;
      usedApprovals.add(approval.id);
      if (definition.type === "human.approval") continue;
      const request = state.events.find(
        (e) =>
          e.type === "approval.requested" &&
          (e.payload as { approvalId?: string })?.approvalId === approval.id,
      );
      const gate: StepDef = {
        id: `recorded-${approval.id}`,
        title: request?.message || "Approve recorded operation",
        type: "human.approval",
        dependsOn: [],
        capabilityProfile: "none",
        config: { reason: request?.message || "Approve recorded operation" },
      };
      executed.push(gate);
      changes.push({
        kind: "gate",
        stepId: gate.id,
        name: gate.title,
        reason: "Recorded manual approval — remains a gate",
        after: gate,
        evidence: refs(attempt.id, request?.seq || event.seq, artifacts, [approval.id]),
      });
    }
    const count = (seen.get(definition.id) || 0) + 1;
    seen.set(definition.id, count);
    const id =
      count === 1 && !executed.some((s) => s.id === definition.id)
        ? definition.id
        : `${definition.id}__attempt_${count}`;
    const after: StepDef = {
      ...structuredClone(definition),
      id,
      dependsOn: definition.dependsOn.map((id) => latest.get(id) || id),
    };
    latest.set(definition.id, id);
    if (
      source.executionMode === "react" &&
      (after.type.startsWith("ai.") || after.type === "artifact.summary")
    )
      after.config.recordedReact = true;
    executed.push(after);
    if (count > 1 && before && digest(definition) !== digest(before))
      changes.push({
        kind: "edited",
        stepId: id,
        name: definition.title,
        reason: "Recorded effective instructions/configuration changed for this attempt",
        before,
        after,
        evidence: refs(attempt.id, event.seq, artifacts),
      });
    const approved = state.approvals
      .filter((a) => a.attemptId === attempt.id && a.status === "approved")
      .map((a) => a.id);
    const kind =
      definition.type === "human.approval"
        ? "gate"
        : count > 1 || !before
          ? "added"
          : digest(definition) !== digest(before)
            ? "edited"
            : "unchanged";
    changes.push({
      kind,
      stepId: id,
      name: definition.title,
      reason:
        count > 1
          ? `Recorded attempt ${count} · ${attempt.id}`
          : kind === "edited"
            ? "Effective configuration differs from the frozen base"
            : kind === "gate"
              ? "Recorded manual approval — remains a gate"
              : "Executed exactly as declared",
      before,
      after,
      evidence: refs(attempt.id, event.seq, artifacts, approved),
    });
  }
  // A final review gate can be approved/rejected after the last executed operation (for example at the detour cap).
  for (const approval of state.approvals.filter((a) => !usedApprovals.has(a.id))) {
    const request = state.events.find(
      (e) =>
        e.type === "approval.requested" &&
        (e.payload as { approvalId?: string })?.approvalId === approval.id,
    );
    if (!request) continue;
    const original = source.steps.find(
      (s) => s.id === approval.stepId && s.type === "human.approval",
    );
    if (original) represented.add(original.id);
    const gate: StepDef =
      original && !executed.some((s) => s.id === original.id)
        ? structuredClone(original)
        : {
            id: `recorded-${approval.id}`,
            title: request.message,
            type: "human.approval",
            dependsOn: [],
            capabilityProfile: "none",
            config: { reason: request.message },
          };
    executed.push(gate);
    changes.push({
      kind: "gate",
      stepId: gate.id,
      name: gate.title,
      reason: `Recorded human boundary (${approval.status}) — remains a gate`,
      after: gate,
      evidence: refs(approval.attemptId, request.seq, [], [approval.id]),
    });
  }
  for (const step of source.steps.filter((s) => !represented.has(s.id))) {
    const skip = state.events.find((e) => e.step === step.id && e.type === "step.skipped");
    const stop = state.events.findLast(
      (e) => e.type === "detour.exhausted" || e.type === `run.${state.status}`,
    );
    if (!skip && !stop) throw Error("Unexecuted step lacks a recorded skip or stop fact");
    changes.push({
      kind: "skipped",
      stepId: step.id,
      name: step.title,
      reason: skip?.message || "Not executed — the recorded run stopped before this step",
      before: step,
      evidence: refs(skip?.attemptId, (skip || stop)!.seq),
    });
  }
  const last = ledger.at(-1)!;
  changes.push({
    kind: "unchanged",
    stepId: "verdict-rules",
    name: "Verdict rules",
    reason: "Acceptance IDs and approved command coverage are preserved",
    evidence: refs(last.attemptId, last.seq),
  });
  if (!executed.length) throw Error("The run has no executable path to adopt");
  // Freeze resolved control flow and exact config. IDs in acceptance/check templates stay stable.
  const definition: WorkflowDef = {
    ...structuredClone(source),
    id: "method-preview",
    executionMode: "recorded",
    revision: source.revision + 1,
    provenance: undefined,
    detourPolicy: undefined,
    runKind: "workflow",
    steps: executed,
  };
  compileWorkflow(definition);
  const draft = FlowSchema.parse({
    id: definition.id,
    name: source.name,
    version: definition.revision,
    source: "run snapshot",
    description: `Adopted exact execution path from ${runId}`,
    lifecycle: "draft",
    adoptedFromRunId: runId,
    archived: false,
    steps: executed.map(methodStep),
    executionTemplate: executed,
    acceptanceTemplate: state.input.criteria,
    checkTemplate: state.input.checks,
  });
  const result = {
    runId,
    runRevision: state.revision,
    studioRevision: studio.revision,
    baseVersion: source.revision,
    sourceRunCount: storage
      .list()
      .filter(
        (s) => s.input.workflow.id === source.id && s.input.workflow.revision === source.revision,
      ).length,
    draft,
    agents: source.agents.map((agent) => ({
      ...structuredClone(agent),
      skills: agent.skills.map((skill) => {
        if (skill.enabled === false || skill.execution?.kind !== "file")
          return structuredClone(skill);
        const content = state.frozenSkills?.[agent.id + ":" + skill.id];
        if (content === undefined)
          throw Error(
            "Recorded file skill content is missing; cannot infer it from the current disk",
          );
        return {
          ...structuredClone(skill),
          execution: { kind: "instructions" as const, text: content },
        };
      }),
    })),
    changes,
  };
  return RunMethodPreview.parse({ ...result, digest: digest(result) });
}

export function adoptRunMethod(storage: Storage, runId: string, value: unknown) {
  const input = AdoptRunInput.parse(value);
  return storage.idempotent("adopt-run:" + input.idempotencyKey, { runId, ...input }, () => {
    const preview = previewRunMethod(storage, runId);
    if (
      preview.runRevision !== input.expectedRunRevision ||
      preview.studioRevision !== input.expectedStudioRevision ||
      preview.digest !== input.operationDigest
    )
      throw Object.assign(
        Error("Run or workspace changed; reload the evidence preview before saving"),
        { status: 409 },
      );
    const store = StoreSchema.parse(storage.setting("studio")!.value);
    const agents = preview.agents.map((a) => ({ ...a, id: randomUUID() }));
    const ids = new Map(preview.agents.map((a, i) => [a.id, agents[i].id]));
    const remap = (step: StepDef): StepDef => ({
      ...step,
      agentId: step.agentId ? ids.get(step.agentId) || step.agentId : undefined,
      config:
        step.type === "control.parallel"
          ? {
              ...step.config,
              branches: (step.config.branches as { agentId: string }[]).map((b) => ({
                ...b,
                agentId: ids.get(b.agentId) || b.agentId,
              })),
            }
          : step.config,
    });
    const template = preview.draft.executionTemplate!.map(remap);
    const draft = FlowSchema.parse({
      ...preview.draft,
      id: randomUUID(),
      name: `${preview.draft.name} · ${runId}`,
      updatedAt: new Date().toISOString(),
      executionTemplate: template,
      steps: template.map(methodStep),
    });
    const saved = storage.saveSetting(
      "studio",
      { ...store, flows: [...store.flows, draft], agents: [...store.agents, ...agents] },
      input.expectedStudioRevision,
    );
    return { id: draft.id, studioRevision: saved.revision };
  });
}
