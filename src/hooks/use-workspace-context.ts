import { useOutletContext } from "react-router";
import type { WorkspaceContext } from "@/hooks/use-workspace";
export function useWorkspace() {
  return useOutletContext<WorkspaceContext>();
}
