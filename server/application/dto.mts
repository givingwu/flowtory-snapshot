import { plannedChecks } from "../../shared/acceptance.mts";
import type { RunState } from "../../shared/contracts.mts";
export const legacyStatus = (status: string) =>
  status === "completed" ? "finished" : status === "queued" ? "starting" : status;
export function record(s: RunState, current?: string | null) {
  return {
    id: s.id,
    task: s.input.task,
    projectId: s.projectId,
    startedAt: s.createdAt,
    endedAt: s.endedAt,
    outcome: current || s.outcome,
    status: s.status,

    executed: !!s.worktree,
    humanMinutes: s.annotations ? s.annotations.humanMinutes : s.input.humanMinutes,
    annotations: s.annotations || null,
    provenance: s.input.workflow.provenance || null,
    revision: s.revision,
    templateId: s.input.workflow.id,
    runKind: s.input.workflow.runKind || "workflow",
  };
}
export function detail(
  s: RunState & {
    currentOutcome?: string | null;
    freshness?: string;
    currentAssessments?: RunState["assessments"];
  },
) {
  const snapshot = s.input.workflow;
  const steps =
    snapshot.executionMode === "react" && !snapshot.steps.length
      ? s.attempts.flatMap((a) => (a.definition ? [a.definition] : []))
      : snapshot.steps;
  return {
    ...s,
    record: record(s, s.currentOutcome),
    status: legacyStatus(s.status),
    executionStatus: s.status,
    criteria: s.input.criteria,
    plannedChecks: s.input.checks || [],
    workflow: {
      name: snapshot.name,
      steps: steps.map((step) => ({
        id: step.id,
        title: step.title,
        role: step.agentId || "Human",
        description: String(step.config.prompt || ""),
        output: step.type,
        model: "codex",
        skills: [],
      })),
      studioSnapshot: {
        agents: snapshot.agents,
        workflow: {
          id: snapshot.id,
          provenance: snapshot.provenance,
          detourPolicy: snapshot.detourPolicy,
          react: snapshot.executionMode === "react" || undefined,
          name: snapshot.name,
          version: snapshot.revision,
          description: "Frozen execution contract",
          source: "run snapshot",
          archived: false,
          steps: steps
            .filter((step) => step.type !== "human.approval")
            .map((step) => ({
              id: step.id,
              name: step.title,
              agentId: step.agentId || "",
              operation:
                (
                  {
                    "ai.analysis": "analysis",
                    "ai.implementation": "implementation",
                    "ai.verification": "verification",
                    "command.check": "testgen",
                    "command.run": "command",
                    "skill.run": "skill",
                    "mcp.call": "mcp",
                    "artifact.summary": "summary",
                    "remote.job": "ci",
                    "deployment.apply": "deploy",
                    "release.apply": "release",
                    "observation.check": "observe",
                    "control.branch": "branch",
                    "control.repeat": "repeat",
                    "control.parallel": "parallel-analysis",
                  } as Record<string, string>
                )[step.type] || "summary",
              description: String(step.config.prompt || ""),
              produces: step.type,
              inputs: step.dependsOn,
              budget:
                step.timeoutMinutes ??
                snapshot.agents.find((a) => a.id === step.agentId)?.timeout ??
                1,
              gate:
                (snapshot.executionMode === "react" &&
                  s.approvals.some((a) => a.stepId === step.id)) ||
                steps.some((s) => s.id === "gate-" + step.id),
              parallel: step.config.parallel === true,
              conditionMapped: step.type === "command.check",
              config: step.config,
            })),
        },
      },
      definition: snapshot,
    },
    checks: s.evidence.map((e) => ({
      id: e.criterionId,
      criterionId: e.criterionId,
      passed: e.passed,
      reference: e.artifactIds[0],
      output: e.output,
      argv: e.argv,
      exitCode: e.exitCode,
    })),
    stepOutputs: Object.entries(s.outputs).map(([id, text]) => ({
      id,
      title: steps.find((st) => st.id === id)?.title || id,
      text,
      reference: "",
    })),
    plan: { plan: s.plan, paths: [], riskReasons: [] },
    pendingStep:
      s.status === "awaiting_approval"
        ? {
            id: s.approvals.at(-1)?.stepId,
            title:
              steps.find((st) => st.id === s.approvals.at(-1)?.stepId)?.title || "Human approval",
            description: "Review the operation and its frozen context",
          }
        : null,
    projectSnapshot: s.input.project,
    verification: {
      id: "verification-" + s.id,
      runId: s.id,
      status: s.status,
      freshness: s.freshness,
      checks: plannedChecks(s.input).map((c) => ({
        id: s.id + "-" + c.id,
        kind: "command",
        criterionIds: c.criterionIds,
      })),
      evidence: s.evidence.map((e) => ({ ...e, artifactRefs: e.artifactIds })),
      assessments: s.currentAssessments || s.assessments,
      review: s.review || null,
    },
    eventCursor: s.events.at(-1)?.seq || 0,
  };
}
