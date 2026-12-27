export type RunRow = {
  runKind?: "ad-hoc" | "workflow";
  startedAt?: string;
  endedAt?: string | null;
  executed?: boolean;
  humanMinutes?: number | null;
  annotations?: import("@/shared/annotations.mts").AnnotationDef | null;
  provenance?: { copyId: string } | null;
  id: string;
  task: string;
  project: string;
  verdict: string;
  state: string;
  progress: string;
  time: string;
};
