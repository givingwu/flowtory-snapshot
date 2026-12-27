import type { Artifact } from "@/shared/contracts.mts";
import type { RunDetail } from "@/types";
export type ArtifactType = "markdown" | "script" | "command" | "asset" | "diff";
export const artifactTypes: ArtifactType[] = ["markdown", "script", "command", "asset", "diff"];
export function artifactName(artifact: Artifact) {
  return artifact.relativePath.split(/[\\/]/).at(-1) || artifact.id;
}
export function artifactType(artifact: Artifact): ArtifactType {
  const name = artifactName(artifact);
  if (artifact.kind === "diff" || /\.(patch|diff)$/i.test(name)) return "diff";
  if (
    /\.(png|jpe?g|gif|webp|pdf|zip)$/i.test(name) ||
    ["asset", "image", "screenshot"].includes(artifact.kind)
  )
    return "asset";
  if (/\.(sh|bash|py|[cm]?[jt]s|tsx|go|sql)$/i.test(name) || artifact.kind === "script")
    return "script";
  if (
    /\.(md|markdown)$/i.test(name) ||
    ["report", "partial-report", "delivery", "parallel-analysis"].includes(artifact.kind)
  )
    return "markdown";
  return "command";
}
export function artifactReferences(artifact: Artifact, detail?: RunDetail | null) {
  return (
    detail?.verification?.evidence.filter((item) => item.artifactRefs.includes(artifact.id)) || []
  );
}
export function artifactStale(artifact: Artifact, detail?: RunDetail | null) {
  return detail?.freshness === "stale" && artifactReferences(artifact, detail).length > 0;
}
export function artifactUrl(runId: string, artifactId: string) {
  return `/api/v1/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}`;
}
export function artifactProducer(artifact: Artifact, detail: RunDetail) {
  const attempt = detail.attempts.find((item) => item.id === artifact.attemptId);
  const step = detail.workflow.steps.find((item) => item.id === attempt?.stepId);
  const index = detail.workflow.steps.findIndex((item) => item.id === step?.id);
  return { attempt, step, number: index < 0 ? "—" : String(index + 1).padStart(2, "0") };
}
export function artifactSize(size: number) {
  return size < 1024
    ? `${size} B`
    : size < 1048576
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / 1048576).toFixed(1)} MB`;
}
export function artifactColor(artifact: Artifact) {
  return {
    diff: "bg-warning",
    markdown: "bg-info",
    script: "bg-primary",
    command: "bg-contract",
    asset: "bg-warning",
  }[artifactType(artifact)];
}
