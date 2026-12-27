import { useQuery } from "@tanstack/react-query";
import { Check, GitCommitHorizontal, Info } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  DefinitionList,
  PageHeading,
  SideColumn,
  WorkspaceColumns,
} from "@/components/workspace/page";
import { Empty, Panel } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { api } from "@/lib/api";
import { RunMethodPreview } from "@/shared/run-method.mts";

const symbols = { skipped: "−", added: "+", edited: "≈", gate: "◇", unchanged: "=" };
const colors = {
  skipped: "text-destructive",
  added: "text-success-foreground",
  edited: "text-info",
  gate: "text-accent-label",
  unchanged: "text-muted-foreground",
};
export default function Page() {
  const { t } = useTranslation();
  const { detail, id } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef(crypto.randomUUID());
  const query = useQuery({
    queryKey: ["studio", "run-method", id],
    queryFn: async () => RunMethodPreview.parse(await api(`/api/v1/runs/${id}/method`)),
    retry: false,
  });
  const preview = query.data;
  if (!preview)
    return (
      <Empty
        title={t("pages.runs.methods.fromRun")}
        description={query.error?.message || t("pages.runs.methods.loading")}
      />
    );
  const version = preview.draft.version;
  const deviations = preview.changes.filter((change) =>
    ["skipped", "added", "edited"].includes(change.kind),
  );
  async function save() {
    if (busy || !preview) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>(`/api/v1/runs/${id}/method`, {
        expectedRunRevision: preview.runRevision,
        expectedStudioRevision: preview.studioRevision,
        operationDigest: preview.digest,
        idempotencyKey: key.current,
      });
      // Rehydrate the authoritative CAS state after the atomic server-side adoption.
      window.location.assign(`/workflows/${result.id}`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkspaceColumns className="[&_h2]:font-normal [&_h2]:text-muted-foreground">
      <div>
        <PageHeading>
          <h1>{t("pages.runs.methods.fromRun")}</h1>
          <p>
            {t("pages.runs.methods.fromDescription", {
              run: id,
              version: preview.baseVersion,
              count: deviations.length,
            })}
          </p>
        </PageHeading>
        <Panel title={t("pages.runs.methods.changes", { version: preview.baseVersion })}>
          {preview.changes.map((change) => (
            <div
              key={`${change.stepId}:${change.kind}:${change.evidence.eventSeqs.join("-")}`}
              className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 text-xs"
            >
              <span
                role="img"
                className={colors[change.kind]}
                aria-label={t(`pages.runs.methods.kind.${change.kind}`)}
              >
                {symbols[change.kind]}
              </span>
              <strong>
                {change.stepId} · {change.name}
              </strong>
              <a
                href={`/runs/${id}?event=${change.evidence.eventSeqs[0]}`}
                className="ml-auto text-right text-muted-foreground underline-offset-4 hover:underline"
              >
                {change.reason}
              </a>
              {(change.evidence.approvalIds.length > 0 ||
                change.evidence.artifactIds.length > 0) && (
                <div className="flex w-full flex-wrap gap-x-3 pl-6 font-mono text-[10px] text-muted-foreground">
                  {change.evidence.approvalIds.map((approval) => (
                    <a key={approval} href={`/runs/${id}?approval=${approval}`}>
                      {approval}
                    </a>
                  ))}
                  {change.evidence.artifactIds.map((artifact) => (
                    <a key={artifact} href={`/runs/${id}/artifacts/${artifact}`}>
                      {artifact}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
          <p className="flex items-start gap-2 border-t border-border p-4 text-xs text-muted-foreground">
            <Info size={14} className="shrink-0" />
            {t("pages.runs.methods.evidenceNote")}
          </p>
        </Panel>
        <Panel title={t("pages.runs.methods.baseVersion")}>
          <p className="flex flex-wrap justify-between gap-4 px-4 pb-4 text-xs">
            <code>
              v1.{preview.baseVersion} · {t("pages.runs.methods.frozen")}
            </code>
            <span className="text-muted-foreground">
              {t("pages.runs.methods.snapshots", { count: preview.sourceRunCount })}
            </span>
          </p>
        </Panel>
      </div>
      <SideColumn>
        <Panel title={t("pages.runs.methods.sourceRun")}>
          <DefinitionList>
            <dt>Run</dt>
            <dd>
              #{id} · {detail?.record.startedAt} · {detail?.record.projectId}
            </dd>
            <dt>{t("pages.runs.methods.verdict")}</dt>
            <dd>{detail?.record.outcome}</dd>
            <dt>{t("pages.runs.methods.deviations")}</dt>
            <dd>
              {deviations.length} —{" "}
              {t("pages.runs.methods.deviationCounts", {
                skipped: deviations.filter((c) => c.kind === "skipped").length,
                added: deviations.filter((c) => c.kind === "added").length,
                edited: deviations.filter((c) => c.kind === "edited").length,
              })}
            </dd>
          </DefinitionList>
        </Panel>
        <Panel title={t("pages.runs.methods.afterSave")}>
          {[
            t("pages.runs.methods.inert"),
            t("pages.runs.methods.keepEvidence"),
            t("pages.runs.methods.copies"),
          ].map((text) => (
            <p key={text} className="flex items-start gap-2 px-4 pb-3 text-xs">
              <Check size={13} className="shrink-0 text-success-foreground" />
              {text}
            </p>
          ))}
        </Panel>
        <Button variant="primary" disabled={busy} onClick={() => void save()}>
          <GitCommitHorizontal size={14} />
          {t("pages.runs.methods.saveDraft", { version })}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {t("pages.runs.methods.neverOverwrite")}
        </p>
        {error && (
          <>
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
            <Button variant="ghost" disabled={busy} onClick={() => void query.refetch()}>
              {t("pages.runs.methods.reload")}
            </Button>
          </>
        )}
      </SideColumn>
    </WorkspaceColumns>
  );
}
