export type RuntimeWorkflow = {
  name: string;
  steps: {
    id: string;
    title: string;
    role: string;
    description: string;
    output: string;
    model: string;
    skills: string[];
  }[];
};
export type Run = {
  runKind?: "ad-hoc" | "workflow";
  templateId?: string;
  id: string;
  task: string;
  outcome: string;
  status: string;
  duration?: string;
  time?: string;
  endedAt?: string;
  startedAt?: string;
  projectId?: string;
  workspaceId?: string; // legacy records only
  humanMinutes?: number | null;
  annotations?: import("@/shared/annotations.mts").AnnotationDef | null;
  provenance?: { copyId: string } | null;
  executed?: boolean;
};
export type Criterion = {
  id: string;
  description: string;
  command: string[];
  kind?: string;
  reports?: { path: string; format: string }[];
  scope?: "task" | "project";
  category?: import("zod").infer<typeof import("@/shared/contracts.mts").Criterion>["category"];
  methods?: import("zod").infer<typeof import("@/shared/contracts.mts").Criterion>["methods"];
  origin?: "user" | "task_suggestion" | "project";
  suggestionSlot?: number;
  required?: boolean;
};
export type RunSeed = {
  executorId?: string;
  sourceRunId?: string;
  workflowId: string;
  projectId: string;
  task: string;
  criteria: Criterion[];
  checks?: import("zod").infer<typeof import("@/shared/contracts.mts").PlannedCheck>[];
};
export type CheckResult = {
  id: string;
  criterionId?: string;
  passed: boolean;
  reference: string;
  output: string;
};
export type RunEvent = {
  seq?: number;
  payload?: unknown;
  attemptId?: string;
  at: string;
  step: string;
  type: string;
  message: string;
};
export type StepOutput = {
  id: string;
  title: string;
  text: string;
  reference: string;
};
export type RunDetail = {
  acceptanceSnapshot?: string | null;
  inputHash?: string;
  manualAssessments?: import("@/shared/contracts.mts").RunState["manualAssessments"];
  input?: { userId?: string };
  annotations?: import("@/shared/annotations.mts").AnnotationDef;
  operations: import("@/shared/delivery.mts").OperationDef[];
  revision: number;
  approvals: import("@/shared/contracts.mts").Approval[];
  artifacts: import("@/shared/contracts.mts").Artifact[];
  attempts: import("@/shared/contracts.mts").Attempt[];
  executionStatus: string;
  record: Run;
  status: string;
  workflow: RuntimeWorkflow & {
    studioSnapshot?: {
      workflow: import("@/lib/workflow-model").Flow;
      agents: import("@/lib/workflow-model").Agent[];
    };
  };
  criteria: Criterion[];
  plannedChecks?: import("zod").infer<typeof import("@/shared/contracts.mts").PlannedCheck>[];
  checks: CheckResult[];
  events: RunEvent[];
  stepOutputs: StepOutput[];
  baseCommit: string | null;
  worktree: string | null;
  freshness: string;
  plan: { plan: string; paths: string[]; riskReasons: string[] } | null;
  pendingStep: { id: string; title: string; description: string } | null;
  riskTriggers: string[];
  projectSnapshot?: {
    id: string;
    name: string;
    source: import("@/lib/workflow-model").Project["source"];
  };
  checkout?: { id: string; projectId: string; resolvedCommit: string; worktreePath: string } | null;
  verification: {
    id: string;
    runId: string;
    status: string;
    freshness: string;
    checks: { id: string; kind: string; criterionIds: string[] }[];
    evidence: { id: string; checkId: string; criterionId: string; artifactRefs: string[] }[];
    assessments: {
      id: string;
      criterionId: string;
      outcome: string;
      reason: string;
      evidenceIds: string[];
    }[];
    review: import("@/shared/contracts.mts").RunState["review"] | null;
  } | null;
};
export type RunsResponse = { runs: Run[]; statuses: Record<string, string> };
export type FolderInfo = {
  path: string;
  gitRoot: string | null;
  hasCommit: boolean;
  baseCommit?: string;
  dirty?: boolean;
};
