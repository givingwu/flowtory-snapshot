import type { Project } from "@/lib/workflow-model";

/** Sidebar metadata must not alter execution digests or immutable run snapshots. */
export function executionProject(project: Project) {
  const { pinned: _pinned, archived: _archived, ...execution } = project;
  return execution;
}
