import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ContentViewer } from "@/components/workspace/content-viewer";
import { Modal } from "@/components/workspace/ui";
import { displayValue } from "@/i18n";
import type { Artifact } from "@/shared/contracts.mts";

export function ArtifactDrawer({
  runId,
  artifact,
  onClose,
}: {
  runId: string;
  artifact: Artifact;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["artifact-content", runId, artifact.id, artifact.digest],
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/v1/runs/${runId}/artifacts/${artifact.id}`, { signal });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw Error(error?.error || t("common.api.requestFailed", { status: response.status }));
      }
      return response.text();
    },
  });
  return (
    <Modal
      drawer
      title={`${displayValue(artifact.kind, t)} · ${artifact.id.slice(-8)}`}
      onClose={onClose}
    >
      <p className="px-5 pt-4 font-mono text-xs text-muted-foreground break-all">
        SHA-256 · {artifact.digest}
      </p>
      {query.isPending ? (
        <p role="status" className="p-5">
          {t("app.viewer.loading")}
        </p>
      ) : query.isError ? (
        <p role="alert" className="p-5 text-destructive-foreground">
          {query.error.message}
        </p>
      ) : (
        <ContentViewer key={artifact.id} content={query.data} kind={artifact.kind} />
      )}
    </Modal>
  );
}
