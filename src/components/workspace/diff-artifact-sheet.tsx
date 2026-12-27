import { ArrowLeft, Copy, Download, FolderOpen, PanelLeftOpen, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useArtifact } from "@/components/workspace/artifact-card";
import { artifactTime } from "@/components/workspace/artifact-rail";
import { DiffModes, DiffViewer, Stats } from "@/components/workspace/diff-viewer";
import { api } from "@/lib/api";
import { artifactName, artifactProducer, artifactReferences, artifactStale } from "@/lib/artifacts";
import { parseDiff } from "@/lib/diff";
import type { RunDetail } from "@/types";
export function DiffArtifactSheet({
  detail,
  artifact,
  collapsed,
  expand,
  actionError,
}: {
  detail: RunDetail;
  artifact: RunDetail["artifacts"][number];
  collapsed: boolean;
  expand: () => void;
  actionError: string;
}) {
  const { t } = useTranslation(),
    query = useArtifact(detail.record.id, artifact);
  const [mode, setMode] = useState<"unified" | "split">("unified"),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false),
    [opening, setOpening] = useState(false),
    [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.getElementById("workspace-artifact-actions")), []);
  const text = query.data ? new TextDecoder().decode(query.data) : "";
  const files = useMemo(() => parseDiff(text), [text]);
  const { step, number } = artifactProducer(artifact, detail),
    references = artifactReferences(artifact, detail),
    stale = artifactStale(artifact, detail);
  const agent = detail.workflow.studioSnapshot?.agents.find((a) => a.id === step?.role);
  const actions = (
    <div className="flex flex-wrap items-center gap-[10px]">
      <Button
        disabled={!query.data}
        onClick={() =>
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setCopied(true);
              setError("");
            })
            .catch((cause) => setError(cause.message))
        }
      >
        <Copy size={13} />
        {t(copied ? "app.artifactViewer.copied" : "app.diff.copyPatch")}
      </Button>
      <Button
        disabled={!query.data}
        onClick={() => {
          if (!query.data) return;
          const url = URL.createObjectURL(
            new Blob([new Uint8Array(query.data)], { type: "text/x-diff" }),
          );
          const link = document.createElement("a");
          link.href = url;
          link.download = artifactName(artifact);
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
        className="flex h-[32px] items-center gap-[6px] rounded-[7px] border border-border bg-secondary px-[12px] text-[12.5px] text-foreground"
      >
        <Download size={13} />
        {t("app.artifacts.download")}
      </Button>
      <Button
        variant="primary"
        disabled={!detail.worktree || opening}
        onClick={() => {
          setOpening(true);
          void api("/api/v1/runs/reveal", { runId: detail.record.id })
            .catch((cause) => setError(cause.message))
            .finally(() => setOpening(false));
        }}
      >
        <FolderOpen size={13} />
        {t("app.diff.openWorktree")}
      </Button>
    </div>
  );
  return (
    <section
      data-testid="artifact-sheet"
      className="min-h-0 min-w-0 space-y-[14px] overflow-y-auto"
      aria-label={t("app.diff.viewer")}
    >
      {host ? createPortal(actions, host) : actions}
      <header className="rounded-[10px] bg-card px-[15px] py-[13px] ring-1 ring-inset ring-border">
        <div className="flex flex-wrap items-center gap-[8px]">
          {collapsed && (
            <Button
              aria-label={t("app.artifactViewer.expand")}
              onClick={expand}
              className="size-[22px] border-0 bg-transparent p-0"
            >
              <PanelLeftOpen size={11} />
            </Button>
          )}
          <span className="rounded-[3px] bg-accent px-[5px] py-[2px] font-mono text-[8.5px] text-muted-foreground">
            PATCH
          </span>
          <h1 className="min-w-0 truncate font-mono text-[13px] font-semibold">
            {artifactName(artifact)}
          </h1>
          <Stats files={files} />
          <div className="ml-auto">
            <DiffModes mode={mode} onChange={setMode} />
          </div>
        </div>
        <p className="mt-[9px] flex flex-wrap items-center gap-[5px] text-[10px] text-muted-foreground">
          <Link to={`/runs/${detail.record.id}`} className="inline-flex items-center gap-[5px]">
            <ArrowLeft size={10} />
            {t("modules.stepInspector.step")} {number} ·{" "}
            {step?.title || t("app.artifacts.runLevel")}
          </Link>
          {step?.role && ` · ${step.role}${agent ? ` v${agent.version}` : ""}`}
          {detail.baseCommit && ` · ${t("app.diff.base")} ${detail.baseCommit.slice(0, 7)}`} ·{" "}
          {t("app.artifactViewer.written")} {artifactTime(artifact.createdAt)}
        </p>
      </header>
      {(error || actionError) && (
        <p
          role="alert"
          className="rounded-[7px] bg-fail-tint p-[10px] text-[10px] text-destructive-foreground"
        >
          {error || actionError}
        </p>
      )}
      <div data-testid="artifact-document">
        {query.isPending ? (
          <p role="status" className="p-[18px] text-muted-foreground">
            {t("app.viewer.loading")}
          </p>
        ) : query.isError ? (
          <p role="alert" className="p-[18px] text-destructive-foreground">
            {query.error.message}
          </p>
        ) : (
          <DiffViewer text={text} mode={mode} onModeChange={setMode} showHeader={false} />
        )}
      </div>
      {references.length > 0 && (
        <p
          className={`flex items-start gap-[8px] rounded-[8px] border px-[11px] py-[9px] text-[10px] text-subtle-foreground ${stale ? "border-review-tint-line bg-review-tint" : "border-border bg-card"}`}
        >
          <ShieldCheck
            className={`size-[13px] shrink-0 ${stale ? "text-warning-foreground" : "text-muted-foreground"}`}
          />
          {t("app.diff.references", {
            conditions: [...new Set(references.map((ref) => ref.criterionId))].join(" · "),
          })}
          {stale ? ` · ${t("app.artifacts.staleReason")}` : ""}
        </p>
      )}
    </section>
  );
}
