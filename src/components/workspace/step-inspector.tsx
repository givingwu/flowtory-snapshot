import {
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Maximize2,
  Pause,
  Play,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ArtifactCard } from "@/components/workspace/artifact-card";
import { LogActions, LogStream } from "@/components/workspace/log-stream";
import { Pill } from "@/components/workspace/ui";
import { displayValue } from "@/i18n";
import { type ArtifactType, artifactStale, artifactType, artifactTypes } from "@/lib/artifacts";
import type { Agent, FlowStep } from "@/lib/workflow-model";
import type { RunDetail } from "@/types";
export function StepInspector({
  step,
  agent,
  detail,
  onTrace,
  onClose,
  onArtifact,
  onNavigate,
}: {
  step: FlowStep;
  agent?: Agent;
  detail?: RunDetail | null;
  onTrace: () => void;
  onClose?: () => void;
  onArtifact?: (id: string) => void;
  onNavigate?: (step: FlowStep) => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState("overview");
  const [paused, setPaused] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [now, setNow] = useState(Date.now());
  const [filterOpen, setFilterOpen] = useState(false),
    [artifactFilter, setArtifactFilter] = useState<ArtifactType | "all">("all"),
    [newest, setNewest] = useState(true);
  const attempts = detail?.attempts.filter((item) => item.stepId === step.id) || [];
  const attempt = attempts.at(-1);
  const events = detail?.events.filter((item) => item.step === step.id) || [];
  const artifacts = (
    detail?.artifacts.filter((item) => attempts.some((attempt) => attempt.id === item.attemptId)) ||
    []
  ).toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shownArtifacts = artifacts
    .filter((item) => artifactFilter === "all" || artifactType(item) === artifactFilter)
    .toSorted((a, b) =>
      newest ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt),
    );
  const output = detail?.stepOutputs.find((item) => item.id === step.id)?.text;
  const stale = artifacts.filter((item) => artifactStale(item, detail));
  const steps = detail?.workflow.studioSnapshot?.workflow.steps || [];
  const index = steps.findIndex((item) => item.id === step.id);
  const number = index >= 0 ? String(index + 1).padStart(2, "0") : step.id;
  const verdict = stale.length
    ? "review"
    : attempt?.status === "failed"
      ? "fail"
      : attempt?.status === "succeeded"
        ? "pass"
        : "running";
  const running = !!attempt && !attempt.endedAt && ["running", "starting"].includes(attempt.status);
  const logContent = JSON.stringify(events);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const duration = attempt
    ? Math.max(
        0,
        Math.floor(
          (Date.parse(attempt.endedAt || new Date(now).toISOString()) -
            Date.parse(attempt.startedAt)) /
            1000,
        ),
      )
    : 0;
  const logMeta = t("app.logs.meta", {
    commands: events.filter((event) =>
      ["command.completed", "check.completed", "tool.called"].includes(event.type),
    ).length,
    events: events.length,
    time: `${Math.floor(duration / 60)}m ${String(duration % 60).padStart(2, "0")}s`,
  });
  return (
    <section
      aria-label={t("app.artifacts.inspector")}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-[12px] border-0 bg-card ring-1 ring-inset ring-border shadow-[-10px_0_26px_var(--shadow)]"
    >
      <header className="h-[91px] shrink-0 border-0 px-[14px] py-[12px] shadow-[inset_0_-1px_0_var(--line)] [&_[data-slot=badge]]:h-[20px] [&_[data-slot=badge]]:py-0 [&_[data-slot=badge]]:text-[8.5px]">
        <div className="flex items-center gap-[10px]">
          <span
            aria-busy={running}
            className="flex h-[38px] w-[42px] shrink-0 flex-col items-center justify-center gap-px rounded-[8px] border border-primary bg-accent-tint-mid font-mono text-accent-text motion-safe:aria-busy:animate-pulse"
          >
            <span className="text-[6.5px] tracking-[0.6px]">{t("modules.stepInspector.step")}</span>
            <span className="text-[13px] font-semibold">{number}</span>
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13.5px] font-semibold">{step.name}</h2>
            <p className="mt-[3px] font-mono text-[8.5px] text-muted-foreground">
              agent: {agent?.name || step.agentId}
              {attempt
                ? ` · ${new Date(attempt.startedAt).toLocaleTimeString([], { hour12: false })} → ${attempt.endedAt ? new Date(attempt.endedAt).toLocaleTimeString([], { hour12: false }) : "…"}`
                : ""}
            </p>
          </div>
          <div className="flex gap-[5px]">
            {onNavigate &&
              [ChevronUp, ChevronDown].map((Icon, direction) => (
                <Button
                  key={String(direction)}
                  aria-label={t(direction ? "app.timeline.next" : "app.timeline.previous")}
                  disabled={
                    index + (direction ? 1 : -1) < 0 || index + (direction ? 1 : -1) >= steps.length
                  }
                  onClick={() => onNavigate(steps[index + (direction ? 1 : -1)])}
                  className="h-[23px] w-[23px] rounded-[6px] border-border bg-secondary p-0 text-muted-foreground"
                >
                  <Icon size={11} />
                </Button>
              ))}
            {onClose && (
              <Button
                aria-label={t("common.dialog.closeDialog")}
                onClick={onClose}
                className="h-[23px] w-[23px] rounded-[6px] border-border bg-secondary p-0 text-muted-foreground"
              >
                <X size={11} />
              </Button>
            )}
          </div>
        </div>
        <div className="mt-[9px] flex items-center gap-[7px]">
          <Pill tone={tab === "logs" && running ? "accent" : verdict}>
            <i />
            {stale.length
              ? displayValue("review", t)
              : attempt
                ? displayValue(attempt.status, t)
                : t("pages.runs.timeline.notStarted")}{" "}
          </Pill>
          <span className="truncate font-mono text-[8.5px] text-muted-foreground">
            {tab === "logs"
              ? logMeta
              : artifacts.filter((item) => artifactStale(item, detail)).length
                ? t("app.artifacts.staleReason")
                : step.description}
          </span>
        </div>
      </header>
      <div className="flex h-[36px] shrink-0 items-stretch gap-[16px] border-b border-border px-[14px]">
        {["overview", "logs"].map((id) => (
          <Button
            key={id}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`h-full gap-[5px] rounded-none border-0 border-b-2 px-0 py-0 text-[11px] ${tab === id ? "border-primary bg-transparent font-semibold text-foreground" : "border-transparent bg-transparent text-muted-foreground"}`}
          >
            {t(`app.artifacts.${id}`)}
            <span className="font-mono text-[8.5px] text-muted-foreground">
              {id === "logs" ? events.length : ""}
            </span>
          </Button>
        ))}
        {tab === "logs" ? (
          <LogActions
            content={logContent}
            searchOpen={searchOpen}
            onSearch={() => setSearchOpen(!searchOpen)}
          />
        ) : (
          onArtifact && (
            <>
              <Button
                aria-label={t("app.preview.filter")}
                aria-expanded={filterOpen}
                onClick={() => setFilterOpen(!filterOpen)}
                className="ml-auto h-full w-[22px] border-0 bg-transparent p-0 text-muted-foreground"
              >
                <SlidersHorizontal className="size-[11px]" />
              </Button>
              <Button
                aria-label={t("app.artifacts.open")}
                disabled={!artifacts.length}
                onClick={() => onArtifact(artifacts[0].id)}
                className="h-full w-[22px] border-0 bg-transparent p-0 text-muted-foreground"
              >
                <Maximize2 className="size-[11px]" />
              </Button>
            </>
          )
        )}
      </div>
      {tab === "logs" ? (
        <LogStream
          content={logContent}
          startedAt={attempt?.startedAt}
          running={running}
          paused={paused}
          onResume={() => setPaused(false)}
          searchOpen={searchOpen}
          onSearchClose={() => setSearchOpen(false)}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto px-[14px] py-[12px]">
          {
            <>
              <p className="mb-[9px] max-h-[92px] overflow-auto whitespace-pre-wrap text-[10.5px] leading-[1.45] text-subtle-foreground">
                {output || step.description}
              </p>
              {stale.length > 0 && (
                <p className="mb-[9px] flex gap-[7px] rounded-[6px] border border-review-tint-line bg-review-tint px-[9px] py-[8px] text-[9.5px] leading-[1.4] text-warning-foreground">
                  <TriangleAlert size={11} className="shrink-0" />
                  {t("app.artifacts.staleReason")}
                </p>
              )}
              {filterOpen && tab === "overview" && (
                <fieldset
                  className="mb-[9px] min-w-0 border-0 p-0 flex flex-wrap gap-[4px]"
                  aria-label={t("app.preview.filter")}
                >
                  {(["all", ...artifactTypes] as const).map((type) => (
                    <Button
                      key={type}
                      aria-pressed={artifactFilter === type}
                      onClick={() => setArtifactFilter(type)}
                      className={`h-[22px] rounded-[4px] px-[6px] py-0 font-mono text-[8px] ${artifactFilter === type ? "border-primary bg-accent-tint text-accent-text" : "border-border bg-secondary text-muted-foreground"}`}
                    >
                      {t(type === "all" ? "app.logs.all" : `app.artifacts.types.${type}`)}
                    </Button>
                  ))}
                </fieldset>
              )}
              <div className="mb-[9px] flex items-center justify-between gap-[9px] font-mono text-[8.5px] leading-[11px] tracking-[0.7px] text-subtle-foreground">
                <h3 className="flex items-center gap-[6px] text-[8.5px] font-normal">
                  {t("app.artifacts.recorded")}
                  <span className="rounded-[3px] bg-accent px-[4px] py-px text-[8px] leading-[10px] tracking-normal text-muted-foreground">
                    {shownArtifacts.length}
                  </span>
                </h3>
                <span className="flex items-center gap-[9px] tracking-normal">
                  <span className="text-warning-foreground">
                    {stale.length ? t("app.timeline.staleCount", { count: stale.length }) : ""}
                  </span>
                  <Button
                    className="h-auto border-0 bg-transparent p-0 font-mono text-[8.5px] font-normal text-muted-foreground"
                    onClick={() => setNewest(!newest)}
                  >
                    {t(newest ? "app.timeline.newest" : "app.preview.oldest")}
                  </Button>
                </span>
              </div>
              <div className="space-y-[9px]">
                {shownArtifacts.map((artifact) => (
                  <ArtifactCard
                    key={artifact.id}
                    runId={detail!.record.id}
                    artifact={artifact}
                    detail={detail}
                    onOpen={() => onArtifact?.(artifact.id)}
                  />
                ))}
                {!shownArtifacts.length && (
                  <p className="py-[20px] text-center text-[10px] text-muted-foreground">
                    {t(artifacts.length ? "app.preview.noMatches" : "app.artifacts.empty")}
                  </p>
                )}
              </div>
            </>
          }
        </div>
      )}
      <footer className="flex h-[46px] shrink-0 items-center justify-between gap-[8px] border-t border-border px-[14px]">
        <Button
          variant="primary"
          className="h-[28px] text-[10px]"
          disabled={!artifacts.length}
          onClick={() => onArtifact?.(artifacts[0].id)}
        >
          <FolderOpen size={11} />
          {t("app.artifacts.open")}
        </Button>
        {tab === "logs" && running ? (
          <Button
            aria-pressed={paused}
            title={t("app.logs.pauseHint")}
            onClick={() => setPaused(!paused)}
            className="h-[24px] gap-[5px] rounded-[5px] border border-border bg-secondary px-[9px] font-mono text-[8px] text-subtle-foreground"
          >
            {paused ? <Play size={9} /> : <Pause size={9} />}{" "}
            {t(paused ? "app.logs.resume" : "app.logs.pause")}
          </Button>
        ) : (
          <Button
            className="h-[28px] border-0 bg-transparent p-0 text-[10px] text-muted-foreground"
            onClick={onTrace}
          >
            {t("modules.stepInspector.openFullTrace")} →
          </Button>
        )}
      </footer>
    </section>
  );
}
