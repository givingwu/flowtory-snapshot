import { ArrowLeft, PanelLeftClose } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  artifactColor,
  artifactName,
  artifactProducer,
  artifactReferences,
  artifactSize,
  artifactStale,
  artifactType,
} from "@/lib/artifacts";
import type { RunDetail } from "@/types";

type Artifact = RunDetail["artifacts"][number];
export const artifactTime = (value?: string | null) =>
  value ? new Date(value).toLocaleTimeString([], { hour12: false }) : "—";
export function ArtifactRail({
  detail,
  artifact,
  onSelect,
  onCollapse,
  onExport,
  exporting,
}: {
  detail: RunDetail;
  artifact: Artifact;
  onSelect: () => void;
  onCollapse: () => void;
  onExport: () => void;
  exporting: boolean;
}) {
  const { t } = useTranslation();
  const { step, attempt, number } = artifactProducer(artifact, detail);
  const stale = detail.artifacts.filter((item) => artifactStale(item, detail)).length;
  const groups = [
    ...detail.workflow.steps.map((step, index) => ({
      key: step.id,
      title: `${t("modules.stepInspector.step")} ${String(index + 1).padStart(2, "0")} · ${step.title}`,
      items: detail.artifacts.filter((item) => artifactProducer(item, detail).step?.id === step.id),
    })),
    {
      key: "run",
      title: t("app.artifacts.runLevel"),
      items: detail.artifacts.filter((item) => !artifactProducer(item, detail).step),
    },
  ].filter((group) => group.items.length);
  return (
    <nav
      aria-label={t("app.artifacts.index")}
      data-testid="artifact-rail"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-[10px] border border-border bg-card"
    >
      <header className="flex h-[36px] shrink-0 items-center justify-between border-b border-border px-[12px]">
        <h2 className="flex items-center gap-[6px] font-mono text-[8.5px] tracking-[0.7px] text-subtle-foreground">
          {t("app.artifacts.index")}
          <span className="rounded-[3px] bg-accent px-[4px] py-px text-[8px] text-muted-foreground">
            {detail.artifacts.length}
          </span>
        </h2>
        <Button
          aria-label={t("app.artifactViewer.collapse")}
          onClick={onCollapse}
          className="h-[22px] w-[22px] border-0 bg-transparent p-0 text-muted-foreground"
        >
          <PanelLeftClose size={11} />
        </Button>
      </header>
      <Link
        to={`/runs/${detail.record.id}`}
        className="block shrink-0 border-b border-border bg-secondary px-[12px] py-[10px]"
      >
        <span className="flex items-center gap-[8px]">
          <span className="grid h-[22px] w-[26px] shrink-0 place-items-center rounded-[5px] border border-primary bg-accent-tint-mid font-mono text-[9.5px] font-semibold text-accent-text">
            {number}
          </span>
          <span className="truncate text-[10.5px] font-semibold">
            {step?.title || t("app.artifacts.runLevel")}
          </span>
          <ArrowLeft size={10} className="ml-auto shrink-0 text-muted-foreground" />
        </span>
        <span className="mt-[6px] block truncate font-mono text-[8px] text-muted-foreground">
          {t("app.artifactViewer.context", {
            count: detail.artifacts.filter((item) => item.attemptId === artifact.attemptId).length,
            total: detail.artifacts.length,
          })}{" "}
          · {artifactTime(attempt?.startedAt)} → {artifactTime(attempt?.endedAt)}
        </span>
      </Link>
      <ArtifactStrip detail={detail} artifact={artifact} onSelect={onSelect} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[4px] py-[4px]">
        {groups.map((group) => (
          <section key={group.key} className="ml-[3px] border-l border-border">
            <h3
              className="flex h-[20px] items-center truncate pl-[8px] font-mono text-[6.5px] uppercase tracking-[0.6px] text-muted-foreground"
              title={group.title}
            >
              {group.title}
            </h3>
            {group.items
              .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
              .map((item) => (
                <div key={item.id} className="relative pl-[8px]">
                  <span
                    className={`absolute -left-[4px] top-[16px] size-[7px] rounded-full ${artifactColor(item)} ${artifactStale(item, detail) ? "ring-1 ring-warning" : ""}`}
                  />
                  <Link
                    aria-current={item.id === artifact.id ? "page" : undefined}
                    to={`/runs/${detail.record.id}/artifacts/${item.id}`}
                    onClick={onSelect}
                    title={artifactName(item)}
                    className={`flex h-[38px] min-w-0 flex-col justify-center gap-[3px] px-[7px] ${item.id === artifact.id ? "bg-accent-tint-mid text-foreground" : "text-subtle-foreground hover:bg-secondary"}`}
                  >
                    <span className="flex min-w-0 items-center gap-[5px]">
                      <span className="min-w-0 flex-1 truncate font-mono text-[9px]">
                        {artifactName(item)}
                      </span>
                      {artifactStale(item, detail) && (
                        <span className="rounded-[3px] bg-review-tint px-[3px] font-mono text-[6px] text-warning-foreground">
                          {t("app.artifacts.stale")}
                        </span>
                      )}
                      <time className="shrink-0 font-mono text-[7px] text-muted-foreground">
                        {artifactTime(item.createdAt)}
                      </time>
                    </span>
                    <span className="truncate font-mono text-[7.5px] text-muted-foreground">
                      {t(`app.artifacts.types.${artifactType(item)}`)} · {artifactSize(item.size)}
                      {artifactReferences(item, detail).length
                        ? ` → ${artifactReferences(item, detail)
                            .map((ref) => ref.criterionId)
                            .join(" · ")}`
                        : ""}
                    </span>
                  </Link>
                </div>
              ))}
          </section>
        ))}
      </div>
      <footer className="flex shrink-0 items-center justify-between border-t border-border px-[12px] py-[9px]">
        <span className="font-mono text-[8px] text-warning-foreground">
          {stale
            ? t("app.artifactViewer.staleFlagged", { count: stale })
            : t("app.artifactViewer.recorded", { count: detail.artifacts.length })}
        </span>
        <Button
          disabled={exporting}
          onClick={onExport}
          className="h-auto border-0 bg-transparent p-0 text-[9px] text-subtle-foreground"
        >
          {t("app.artifactViewer.export")} →
        </Button>
      </footer>
    </nav>
  );
}
function ArtifactStrip({
  detail,
  artifact,
  onSelect,
}: {
  detail: RunDetail;
  artifact: Artifact;
  onSelect: () => void;
}) {
  const began = Date.parse(detail.record.startedAt || detail.artifacts[0]?.createdAt || ""),
    ended = Date.parse(detail.record.endedAt || new Date().toISOString()),
    total = Math.max(1, ended - began);
  const pos = (value: string) =>
    Math.max(0, Math.min(100, ((Date.parse(value) - began) / total) * 100));
  return (
    <div
      data-testid="artifact-run-strip"
      className="shrink-0 border-b border-border px-[14px] pb-[11px] pt-[9px]"
    >
      <div className="mb-[5px] flex justify-between font-mono text-[7.5px] text-muted-foreground">
        <span>{artifactTime(detail.record.startedAt)}</span>
        <span>{Math.round(total / 1000)}s</span>
        <span>{artifactTime(detail.record.endedAt)}</span>
      </div>
      <div className="relative h-[36px]">
        <span className="absolute inset-x-0 top-[8px] h-[2px] bg-border" />
        {detail.attempts.map((item) => (
          <span
            key={item.id}
            className={`absolute top-[5px] h-[6px] min-w-[2px] rounded-[1px] ${item.id === artifact.attemptId ? "bg-primary" : "bg-contract"}`}
            style={{
              left: `${pos(item.startedAt)}%`,
              width: `${Math.max(0, pos(item.endedAt || new Date().toISOString()) - pos(item.startedAt))}%`,
            }}
          />
        ))}
        {detail.events
          .filter((event) => event.type === "approval.requested")
          .map((event) => (
            <span
              key={event.seq || event.at}
              className="absolute top-[5px] size-[5px] rotate-45 bg-warning"
              style={{ left: `${pos(event.at)}%` }}
            />
          ))}
        {detail.artifacts.map((item, index) => (
          <Link
            key={item.id}
            to={`/runs/${detail.record.id}/artifacts/${item.id}`}
            aria-label={artifactName(item)}
            onClick={onSelect}
            className={`absolute size-[6px] -translate-x-1/2 rounded-full ${artifactColor(item)} ${item.id === artifact.id ? "ring-[1.5px] ring-primary" : ""}`}
            style={{
              left: `${Math.min(98, Math.max(2, pos(item.createdAt)))}%`,
              top: index % 2 ? 24 : 19,
            }}
          />
        ))}
      </div>
    </div>
  );
}
