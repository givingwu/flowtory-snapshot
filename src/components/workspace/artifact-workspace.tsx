import {
  ArrowLeft,
  ArrowUpRight,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  PanelLeftOpen,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { ArtifactBody, useArtifact } from "@/components/workspace/artifact-card";
import { ArtifactRail, artifactTime } from "@/components/workspace/artifact-rail";
import { DiffArtifactSheet } from "@/components/workspace/diff-artifact-sheet";
import { displayValue } from "@/i18n";
import {
  artifactName,
  artifactProducer,
  artifactReferences,
  artifactSize,
  artifactStale,
  artifactType,
  artifactUrl,
} from "@/lib/artifacts";
import type { RunDetail } from "@/types";

type Artifact = RunDetail["artifacts"][number];
export function ArtifactWorkspace({
  detail,
  artifactId,
}: {
  detail: RunDetail;
  artifactId: string;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState("rendered"),
    [collapsed, setCollapsed] = useState(false),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState("");
  const artifact = detail.artifacts.find((item) => item.id === artifactId);
  if (!artifact) return <p role="alert">{t("app.artifacts.notFound")}</p>;
  async function exportBundle() {
    setExporting(true);
    setError("");
    try {
      const files = await Promise.all(
        detail.artifacts.map(async (item) => {
          const response = await fetch(artifactUrl(detail.record.id, item.id));
          if (!response.ok) throw Error(`HTTP ${response.status}`);
          const bytes = new Uint8Array(await response.arrayBuffer());
          let binary = "";
          for (const byte of bytes) binary += String.fromCharCode(byte);
          return { ...item, encoding: "base64", content: btoa(binary) };
        }),
      );
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ runId: detail.record.id, files }, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${detail.record.id}-artifacts.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setExporting(false);
    }
  }
  return (
    <div
      data-testid="artifact-workspace"
      className={`grid h-[calc(100dvh-92px)] min-h-[460px] gap-[16px] max-[900px]:h-auto max-[900px]:grid-cols-1 ${collapsed ? "grid-cols-1" : "grid-cols-[236px_minmax(0,1fr)]"}`}
    >
      {!collapsed && (
        <div className="min-h-0 max-[900px]:h-[330px]">
          <ArtifactRail
            detail={detail}
            artifact={artifact}
            onSelect={() => setTab("rendered")}
            onCollapse={() => setCollapsed(true)}
            onExport={() => void exportBundle()}
            exporting={exporting}
          />
        </div>
      )}
      {artifactType(artifact) === "diff" ? (
        <DiffArtifactSheet
          key={artifact.id}
          detail={detail}
          artifact={artifact}
          collapsed={collapsed}
          expand={() => setCollapsed(false)}
          actionError={error}
        />
      ) : (
        <ArtifactSheet
          key={artifact.id}
          detail={detail}
          artifact={artifact}
          tab={tab}
          setTab={setTab}
          collapsed={collapsed}
          expand={() => setCollapsed(false)}
          actionError={error}
        />
      )}
    </div>
  );
}
function ArtifactSheet({
  detail,
  artifact,
  tab,
  setTab,
  collapsed,
  expand,
  actionError,
}: {
  detail: RunDetail;
  artifact: Artifact;
  tab: string;
  setTab: (value: string) => void;
  collapsed: boolean;
  expand: () => void;
  actionError: string;
}) {
  const { t } = useTranslation();
  const query = useArtifact(detail.record.id, artifact);
  const [error, setError] = useState(""),
    [copied, setCopied] = useState(false),
    [searching, setSearching] = useState(false),
    [search, setSearch] = useState("");
  const producer = artifactProducer(artifact, detail),
    references = artifactReferences(artifact, detail);
  const versions = detail.artifacts
    .filter(
      (item) =>
        item.relativePath === artifact.relativePath &&
        artifactProducer(item, detail).step?.id === producer.step?.id,
    )
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const text = query.data ? new TextDecoder().decode(query.data) : "",
    lines = query.data && artifactType(artifact) !== "asset" ? text.split("\n").length : null;
  const raw = artifactUrl(detail.record.id, artifact.id),
    iconClass = "text-muted-foreground";
  return (
    <section
      data-testid="artifact-sheet"
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[12px] border border-border bg-card max-[900px]:min-h-[600px]"
    >
      <header className="shrink-0 border-b border-border px-[18px] py-[13px]">
        <div className="flex flex-wrap items-center gap-[9px]">
          {collapsed && (
            <Button
              aria-label={t("app.artifactViewer.expand")}
              onClick={expand}
              className="size-[22px] border-0 bg-transparent p-0"
            >
              <PanelLeftOpen size={11} />
            </Button>
          )}
          <span className="rounded-[4px] bg-info-tint px-[6px] py-[3px] font-mono text-[8px] text-info">
            {artifactType(artifact) === "markdown"
              ? "MD"
              : artifactType(artifact) === "command"
                ? "CMD"
                : artifactType(artifact) === "asset"
                  ? "FILE"
                  : artifactName(artifact).split(".").at(-1)?.slice(0, 4).toUpperCase() || "CODE"}
          </span>
          <h1
            className="min-w-0 max-w-[45%] truncate font-mono text-[14px] font-semibold leading-[18px] tracking-normal"
            title={artifactName(artifact)}
          >
            {artifactName(artifact)}
          </h1>
          {[artifactSize(artifact.size), artifactTime(artifact.createdAt)].map((value) => (
            <span
              key={value}
              className="rounded-[4px] border border-border bg-secondary px-[6px] py-[2px] font-mono text-[8px] text-muted-foreground"
            >
              {value}
            </span>
          ))}
          <div className="ml-auto flex items-center gap-[6px]">
            <Button
              className="h-[26px] gap-[5px] rounded-[6px] bg-secondary px-[9px] text-[9px] text-subtle-foreground"
              onClick={() => {
                void navigator.clipboard
                  .writeText(artifact.relativePath)
                  .then(() => {
                    setCopied(true);
                    setError("");
                  })
                  .catch((cause) => setError(cause.message));
              }}
            >
              <Copy size={10} />
              {t(copied ? "app.artifactViewer.copied" : "app.artifacts.copyPath")}
            </Button>
            <a
              href={`${raw}?download=1`}
              download={artifactName(artifact)}
              className="flex h-[26px] items-center gap-[5px] rounded-[6px] border border-border bg-secondary px-[9px] text-[9px] text-subtle-foreground"
            >
              <Download size={10} />
              {t("app.artifacts.download")}
            </a>
            <a
              href={raw}
              target="_blank"
              rel="noreferrer"
              className="flex h-[26px] items-center gap-[5px] rounded-[6px] bg-primary px-[9px] text-[9px] font-semibold text-primary-foreground"
            >
              <ExternalLink size={10} />
              {t("app.artifactViewer.raw")}
            </a>
          </div>
        </div>
        <div className="mt-[7px] flex flex-wrap items-center gap-[8px] font-mono text-[8.5px] leading-[11px] text-muted-foreground">
          <Link to={`/runs/${detail.record.id}`} className="flex items-center gap-[5px]">
            <ArrowLeft size={9} />
            {t("modules.stepInspector.step")} {producer.number} ·{" "}
            {producer.step?.title || t("app.artifacts.runLevel")}
          </Link>
          {producer.step && <span>agent: {producer.step.role}</span>}
          <span className="flex items-center gap-[5px]">
            <Clock3 size={9} />
            {t("app.artifactViewer.written")} {artifactTime(artifact.createdAt)}
          </span>
          <span className="ml-auto flex items-center gap-[5px]">
            <Link2 size={10} />
            {references.length
              ? `${t("app.artifacts.referencedBy")} ${references.map((ref) => ref.criterionId).join(" · ")}`
              : t("app.artifactViewer.noReferences")}
          </span>
        </div>
      </header>
      <div className="flex h-[34px] shrink-0 items-stretch gap-[16px] border-b border-border px-[18px]">
        {["rendered", "source", "history"].map((value) => (
          <Button
            key={value}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            className={`h-full gap-[5px] rounded-none border-0 border-b-2 bg-transparent px-0 text-[10.5px] ${tab === value ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground"}`}
          >
            {t(value === "history" ? "app.artifactViewer.history" : `app.artifacts.${value}`)}
            <span className="font-mono text-[8px] text-muted-foreground">
              {value === "source" && lines
                ? t("app.artifactViewer.lines", { count: lines })
                : value === "history"
                  ? versions.length
                  : ""}
            </span>
          </Button>
        ))}
        <div className="ml-auto flex items-center gap-[10px]">
          <FileText size={11} className={iconClass} />
          <Button
            aria-label={t("app.artifactViewer.search")}
            onClick={() => setSearching(!searching)}
            className="size-[22px] border-0 bg-transparent p-0 text-muted-foreground"
          >
            <Search size={11} />
          </Button>
        </div>
      </div>
      {(error || actionError) && (
        <p
          role="alert"
          className="border-b border-border p-[8px] text-[10px] text-destructive-foreground"
        >
          {error || actionError}
        </p>
      )}
      {searching && (
        <div className="flex shrink-0 items-center gap-[8px] border-b border-border px-[18px] py-[6px]">
          <input
            aria-label={t("app.artifactViewer.search")}
            className="m-0 h-[26px] flex-1 rounded border border-input bg-secondary px-[8px] text-[10px]"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <span className="font-mono text-[9px] text-muted-foreground">
            {search ? text.toLowerCase().split(search.toLowerCase()).length - 1 : 0}{" "}
            {t("app.artifactViewer.matches")}
          </span>
          <Button
            className="h-[26px] text-[9px]"
            onClick={() => {
              setTab("source");
              setSearching(false);
            }}
          >
            {t("app.artifacts.source")}
          </Button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_238px] max-[1200px]:grid-cols-1 max-[1200px]:overflow-auto">
        <div
          data-testid="artifact-document"
          className="min-h-0 min-w-0 overflow-y-auto max-[1200px]:min-h-[400px]"
        >
          {query.isPending ? (
            <p role="status" className="p-[18px] text-muted-foreground">
              {t("app.viewer.loading")}
            </p>
          ) : query.isError ? (
            <p role="alert" className="p-[18px] text-destructive-foreground">
              {query.error.message}
            </p>
          ) : tab === "history" ? (
            <RecordedHistory versions={versions} selected={artifact} detail={detail} />
          ) : tab === "source" && artifactType(artifact) !== "asset" ? (
            <pre className="whitespace-pre-wrap break-words px-[22px] py-[18px] font-mono text-[10px] leading-[18px]">
              {search
                ? text
                    .split(new RegExp(`(${search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"))
                    .map((part, index) =>
                      part.toLowerCase() === search.toLowerCase() ? (
                        <mark
                          key={String(index)}
                          className="bg-review-tint text-warning-foreground"
                        >
                          {part}
                        </mark>
                      ) : (
                        part
                      ),
                    )
                : text}
            </pre>
          ) : (
            <>
              <ArtifactBody artifact={artifact} bytes={query.data} />
              {artifactType(artifact) === "markdown" && (
                <ArtifactRelated detail={detail} artifact={artifact} lines={lines} />
              )}
            </>
          )}
        </div>
        <ArtifactProvenance detail={detail} artifact={artifact} versions={versions} lines={lines} />
      </div>
    </section>
  );
}
function RecordedHistory({
  versions,
  selected,
  detail,
}: {
  versions: Artifact[];
  selected: Artifact;
  detail: RunDetail;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-[8px] p-[18px]">
      <p className="mb-[12px] text-[10px] text-muted-foreground">
        {t("app.artifactViewer.historyHelp")}
      </p>
      {versions.map((item) => (
        <Link
          key={item.id}
          to={`/runs/${detail.record.id}/artifacts/${item.id}`}
          className={`flex items-center justify-between gap-[8px] rounded-[6px] border border-border p-[10px] font-mono text-[9px] ${selected.id === item.id ? "bg-accent-tint-mid" : "bg-secondary"}`}
        >
          <span>
            {artifactTime(item.createdAt)} · {artifactSize(item.size)}
          </span>
          <span>{item.digest.slice(0, 8)}</span>
          <span>{item.id === selected.id ? t("app.artifactViewer.selected") : "↗"}</span>
        </Link>
      ))}
    </div>
  );
}
function ArtifactProvenance({
  detail,
  artifact,
  versions,
  lines,
}: {
  detail: RunDetail;
  artifact: Artifact;
  versions: Artifact[];
  lines: number | null;
}) {
  const { t } = useTranslation();
  const { step, attempt, number } = artifactProducer(artifact, detail);
  const label = "mb-[7px] font-mono text-[8px] tracking-[0.6px] text-muted-foreground";
  return (
    <aside
      data-testid="artifact-provenance"
      className="flex min-h-0 flex-col gap-[14px] overflow-y-auto border-l border-border bg-card px-[14px] py-[16px] max-[1200px]:border-l-0 max-[1200px]:border-t"
    >
      <section>
        <h2 className={label}>{t("app.artifacts.producedBy")}</h2>
        <Link to={`/runs/${detail.record.id}`} className="flex items-center gap-[8px]">
          <span className="grid h-[20px] w-[24px] shrink-0 place-items-center rounded-[4px] border border-primary bg-accent-tint-mid font-mono text-[8.5px] font-semibold text-accent-text">
            {number}
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-medium">
              {step?.title || t("app.artifacts.runLevel")}
            </span>
            <span className="block font-mono text-[8px] text-muted-foreground">
              {step ? `agent: ${step.role} · ` : ""}
              {attempt ? displayValue(attempt.status, t) : "—"}
            </span>
          </span>
        </Link>
      </section>
      <dl className="space-y-[14px] font-mono text-[8.5px] text-subtle-foreground">
        {[
          [t("app.artifactViewer.written"), artifactTime(artifact.createdAt)],
          [
            t("app.artifactViewer.size"),
            `${artifactSize(artifact.size)}${lines ? ` · ${t("app.artifactViewer.lines", { count: lines })}` : ""}`,
          ],
          ["SHA-256", artifact.digest.slice(0, 10)],
        ].map(([key, value]) => (
          <div key={key} className="flex justify-between gap-[8px]">
            <dt className="text-muted-foreground">{key}</dt>
            <dd className="m-0" title={key === "SHA-256" ? artifact.digest : undefined}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <section>
        <h2 className={label}>{t("app.artifacts.referencedBy")}</h2>
        <div className="space-y-[5px]">
          {artifactReferences(artifact, detail).map((ref) => {
            const outcome =
              detail.verification?.assessments.find((item) => item.criterionId === ref.criterionId)
                ?.outcome || "review";
            return (
              <Link
                key={ref.id}
                to={`/runs/${detail.record.id}`}
                title={detail.criteria.find((item) => item.id === ref.criterionId)?.description}
                className={`flex items-center justify-between rounded-[4px] px-[7px] py-[4px] font-mono text-[8.5px] ${outcome === "pass" ? "bg-pass-tint text-success-foreground" : outcome === "fail" ? "bg-fail-tint text-destructive-foreground" : "bg-review-tint text-warning-foreground"}`}
              >
                <span>
                  {ref.criterionId} · {displayValue(outcome, t)}
                </span>
                <ArrowUpRight size={9} />
              </Link>
            );
          })}
          {!artifactReferences(artifact, detail).length && (
            <p className="text-[9px] text-muted-foreground">—</p>
          )}
        </div>
      </section>
      <section>
        <h2 className={label}>{t("app.artifactViewer.versions")}</h2>
        <div className="space-y-[7px]">
          {versions.map((item) => (
            <Link
              key={item.id}
              to={`/runs/${detail.record.id}/artifacts/${item.id}`}
              className="flex items-center gap-[7px] font-mono text-[8px] text-muted-foreground"
            >
              <span
                className={`size-[5px] rounded-full ${item.id === artifact.id ? "bg-primary" : "bg-contract"}`}
              />
              <span>{item.digest.slice(0, 7)}</span>
              <span>{artifactTime(item.createdAt)}</span>
              {item.id === artifact.id && (
                <span className="ml-auto text-accent-text">{t("app.artifactViewer.selected")}</span>
              )}
            </Link>
          ))}
        </div>
        <p className="mt-[8px] text-[8px] leading-[1.4] text-muted-foreground">
          {t("app.artifactViewer.historyHelp")}
        </p>
      </section>
      <div className="flex-1" />
      {artifactStale(artifact, detail) && (
        <p className="flex gap-[7px] rounded-[6px] border border-review-tint-line bg-review-tint px-[9px] py-[8px] text-[9px] leading-[1.4] text-warning-foreground">
          <TriangleAlert size={11} className="shrink-0" />
          {t("app.artifacts.staleReason")}
        </p>
      )}
    </aside>
  );
}

function ArtifactRelated({
  detail,
  artifact,
  lines,
}: {
  detail: RunDetail;
  artifact: Artifact;
  lines: number | null;
}) {
  const { t } = useTranslation();
  const related = detail.artifacts
    .filter(
      (item) =>
        item.id !== artifact.id &&
        item.relativePath !== artifact.relativePath &&
        item.attemptId === artifact.attemptId,
    )
    .slice(0, 6);
  return (
    <footer className="space-y-[8px] px-[22px] pb-[18px]">
      {related.length > 0 && (
        <>
          <h2 className="font-mono text-[8px] uppercase tracking-[0.6px] text-muted-foreground">
            {t("app.artifactViewer.related")}
          </h2>
          <div className="flex flex-wrap gap-[6px]">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/runs/${detail.record.id}/artifacts/${item.id}`}
                className="flex min-w-0 max-w-full items-center gap-[5px] rounded-[5px] border border-border bg-secondary px-[7px] py-[4px] font-mono text-[8px] text-subtle-foreground"
              >
                <FileText size={9} className="shrink-0" />
                <span className="truncate">{artifactName(item)}</span>
              </Link>
            ))}
          </div>
          <Link
            to={`/runs/${detail.record.id}/artifacts/${related[0].id}`}
            className="flex items-center gap-[10px] rounded-[7px] border border-border bg-secondary px-[11px] py-[9px] text-[10px] text-subtle-foreground"
          >
            <FileText size={12} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              {t("app.artifactViewer.next")} · {artifactName(related[0])}
            </span>
            <ArrowUpRight size={11} />
          </Link>
        </>
      )}
      <p className="flex flex-wrap justify-between gap-[8px] border-t border-border pt-[8px] font-mono text-[8px] text-muted-foreground">
        <span>
          {artifactSize(artifact.size)}
          {lines ? ` · ${t("app.artifactViewer.lines", { count: lines })}` : ""} ·{" "}
          {artifactType(artifact)}
        </span>
        {artifactStale(artifact, detail) && (
          <span className="text-warning-foreground">{t("app.artifacts.stale")}</span>
        )}
      </p>
    </footer>
  );
}
