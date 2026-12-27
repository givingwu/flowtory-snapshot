import { useParams } from "react-router";
import { ArtifactWorkspace } from "@/components/workspace/artifact-workspace";
import { useWorkspace } from "@/hooks/use-workspace-context";
export default function Page() {
  const { artifactId } = useParams();
  const { detail } = useWorkspace();
  return detail ? <ArtifactWorkspace detail={detail} artifactId={artifactId || ""} /> : null;
}
