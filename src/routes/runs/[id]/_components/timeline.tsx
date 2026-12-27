import { ChevronDown, ChevronRight, Minus, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/workspace/ui";
import { displayValue } from "@/i18n";
import { recordedDetours } from "@/lib/detours";
import { runProgress, stepProduction } from "@/lib/run-process";
import type { Flow, FlowStep } from "@/lib/workflow-model";
import type { RunDetail } from "@/types";
export function Timeline({
  flow,
  detail,
  onStep,
  selectedId,
}: {
  flow: Flow;
  detail?: RunDetail | null;
  onStep: (s: FlowStep) => void;
  selectedId?: string;
}) {
  const { t } = useTranslation();
  const [declared, setDeclared] = useState(true),
    [expanded, setExpanded] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const live =
    !!detail &&
    !detail.record.endedAt &&
    !["completed", "failed", "cancelled", "interrupted"].includes(detail.status);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);
  const began = Date.parse(detail?.record.startedAt || new Date(now).toISOString()),
    ended = Date.parse(detail?.record.endedAt || new Date(now).toISOString()),
    total = Math.max(1 / 60, (ended - began) / 60000);
  const seconds = (minutes: number) => {
    const value = Math.round(minutes * 60);
    return value >= 60
      ? `${Math.floor(value / 60)}m ${String(value % 60).padStart(2, "0")}s`
      : `${value}s`;
  };
  const clock = (fraction: number) =>
    new Date(began + total * fraction * 60000).toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      ...(total < 2 ? { second: "2-digit" } : {}),
    });
  const gates = (detail?.events || [])
    .filter((event) => event.type === "approval.requested")
    .map((event) => {
      const payload = event.payload as { approvalId?: string } | undefined;
      const approval = detail?.approvals.find((item) => item.id === payload?.approvalId);
      const decision =
        approval?.decisionAt ||
        detail?.events.find(
          (item) =>
            item.step === event.step &&
            item.at >= event.at &&
            ["approval.approved", "approval.rejected", "approval.invalidated"].includes(item.type),
        )?.at;
      return {
        event,
        start: (Date.parse(event.at) - began) / 60000,
        end:
          (Date.parse(decision || detail?.record.endedAt || new Date(now).toISOString()) - began) /
          60000,
      };
    });
  const edits = (detail?.events || []).filter((event) => event.type === "worktree.changed");
  const progress = runProgress(flow, detail);
  const detours = recordedDetours(detail);
  const dispatches =
    detail?.events.filter((event) =>
      [
        "react.observed",
        "react.decision",
        "react.dispatched",
        "react.assessed",
        "react.repeated",
        "react.human_required",
        "react.exhausted",
      ].includes(event.type),
    ) || [];
  const overCount = flow.steps.filter((step) => {
    const attempt = detail?.attempts.filter((a) => a.stepId === step.id).at(-1);
    if (!attempt) return false;
    const start = (Date.parse(attempt.startedAt) - began) / 60000;
    const end = (Date.parse(attempt.endedAt || new Date(now).toISOString()) - began) / 60000;
    const wait = gates
      .filter(({ event }) => event.step === step.id)
      .reduce(
        (sum, item) => sum + Math.max(0, Math.min(end, item.end) - Math.max(start, item.start)),
        0,
      );
    return end - start - wait > step.budget;
  }).length;
  const runningAttempt = detail?.attempts.find((a) => a.status === "running") || null;
  const runningId = runningAttempt?.stepId || null;
  const pendingId = detail?.pendingStep?.id?.replace(/^gate-/, "") || null;
  const gateHold = !runningAttempt && !!detail?.pendingStep;
  const clamp = (minutes: number) => Math.max(0, Math.min(1, minutes / total));
  const lastEventAt = detail?.events.at(-1)?.at;
  const nowFrac = runningAttempt
    ? clamp((now - began) / 60000)
    : gateHold && lastEventAt
      ? clamp((Date.parse(lastEventAt) - began) / 60000)
      : null;
  const activity = runningId
    ? (() => {
        const stepEvents = (detail?.events || []).filter((e) => e.step === runningId);
        for (const event of [...stepEvents].reverse()) {
          if (event.type === "tool.called") return event.message;
          if (event.type !== "runtime.item") continue;
          const payload = event.payload as
            | { tool?: string; arguments?: { path?: string } }
            | undefined;
          if (payload?.tool)
            return payload.arguments?.path
              ? `${payload.tool} · ${payload.arguments.path}`
              : payload.tool;
        }
        return null;
      })()
    : null;
  return (
    <section
      data-testid="run-timeline"
      className="overflow-hidden rounded-[10px] bg-card ring-1 ring-inset ring-border"
    >
      {dispatches.length > 0 && (
        <details className="border-b border-border px-[14px] py-2 text-xs">
          <summary className="cursor-pointer break-words font-medium">
            {t("pages.workflows.editor.react")} · {dispatches.at(-1)?.message}
          </summary>
          <ol className="mt-2 grid gap-1 break-words text-muted-foreground">
            {dispatches.map((event) => (
              <li key={event.seq}>
                <span className="mr-2 font-mono text-foreground">
                  {t("app.timeline." + event.type)}
                </span>
                {event.message}
              </li>
            ))}
          </ol>
        </details>
      )}
      <header className="flex min-h-[38px] flex-wrap items-center justify-between gap-[8px] border-b border-border px-[14px] py-[6px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <h2 className="text-[12.5px] font-semibold">{t("app.timeline.title")}</h2>
          <span className="font-mono text-[9px] text-muted-foreground">
            {t("app.timeline.progress", {
              completed: progress.completed,
              total: progress.total,
              approved: progress.approved,
              gates: progress.gates,
            })}
          </span>
          <Button
            aria-pressed={declared}
            className={`h-[15px] gap-[5px] rounded-[4px] px-[7px] py-0 font-mono text-[8px] ${declared ? "border-primary bg-accent-tint-soft text-accent-text" : "border-border bg-transparent text-muted-foreground"}`}
            onClick={() => setDeclared(!declared)}
          >
            <Minus size={9} />
            {t("app.timeline.contracts")}
          </Button>
        </div>
        <div className="flex items-center gap-[10px] font-mono text-[9px]">
          {overCount > 0 && (
            <span className="text-warning-foreground">
              {t("app.timeline.overCount", { count: overCount })}
            </span>
          )}
          {(flow.detourPolicy || detours.length > 0) && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <span className="h-1 w-3 rounded bg-warning" />
              {t("modules.runTimeline.detour")}
            </span>
          )}
          <span className="h-[10px] w-px bg-border" aria-hidden />
          <div
            role="progressbar"
            aria-label={t("app.timeline.title")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            className="h-[4px] w-[80px] overflow-hidden rounded-[2px] bg-track-line"
          >
            <div
              className="h-full rounded-[2px] bg-primary"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <span className="text-accent-text">{progress.percent}%</span>
        </div>
      </header>
      <div className="grid h-[22px] grid-cols-[178px_minmax(0,1fr)_64px] items-center gap-[12px] px-[14px] font-mono text-[8px] tracking-[0.6px] text-muted-foreground max-[760px]:grid-cols-[140px_minmax(0,1fr)_54px]">
        <span>{t("modules.runTimeline.step")}</span>
        <div className="relative h-[16px]">
          {Array.from({ length: 7 }, (_, i) => (
            <span
              key={String(i)}
              className={`absolute top-[2px] whitespace-nowrap ${i === 0 ? "" : i === 6 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${(i / 6) * 100}%` }}
            >
              {clock(i / 6)}
            </span>
          ))}
        </div>
        <span className="text-right">{t("app.timeline.duration")}</span>
      </div>
      <div className="relative">
        {nowFrac !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 z-[1] left-[204px] right-[90px] max-[760px]:left-[166px] max-[760px]:right-[80px] max-[760px]:hidden"
          >
            <span
              className="absolute top-[-20px] -translate-x-1/2 whitespace-nowrap rounded-[4px] px-[5px] font-mono text-[8px] leading-[14px]"
              style={{
                left: `${nowFrac * 100}%`,
                background: gateHold ? "var(--review-tint)" : "var(--info-tint)",
                border: `1px solid ${gateHold ? "var(--review)" : "var(--info)"}`,
                color: gateHold ? "var(--warning-foreground)" : "var(--info)",
              }}
            >
              {gateHold ? t("app.timeline.pausedGate") : t("app.timeline.now")}
            </span>
            <div
              className="absolute inset-y-0 w-px opacity-[0.55]"
              style={{
                left: `${nowFrac * 100}%`,
                background: gateHold ? "var(--review)" : "var(--info)",
              }}
            />
          </div>
        )}
        {flow.steps
          .flatMap((step, index) => {
            const attempts = detail?.attempts.filter((a) => a.stepId === step.id) || [];
            return (attempts.length ? attempts : [undefined]).map((attempt, repeat) => ({
              step,
              index,
              attempt,
              repeat,
            }));
          })
          .map(({ step, index, attempt, repeat }) => {
            const start = attempt ? (Date.parse(attempt.startedAt) - began) / 60000 : 0,
              duration = attempt
                ? Math.max(
                    1 / 60,
                    (Date.parse(attempt.endedAt || new Date(now).toISOString()) -
                      Date.parse(attempt.startedAt)) /
                      60000,
                  )
                : 0;
            const waits = gates.filter(({ event }) => event.step === step.id);
            const segments = waits.reduce(
              (ranges, wait) =>
                ranges.flatMap(([from, to]) =>
                  wait.end <= from || wait.start >= to
                    ? [[from, to]]
                    : [
                        [from, Math.max(from, wait.start)],
                        [Math.min(to, wait.end), to],
                      ].filter(([a, b]) => b > a),
                ),
              [[start, start + duration]],
            );
            const activeDuration = segments.reduce((sum, [from, to]) => sum + to - from, 0);
            const over = activeDuration > step.budget;
            const production = stepProduction(step, detail, attempt?.id);
            const summary = [
              step.agentId,
              ...(production.edits ? [t("app.timeline.edits", { count: production.edits })] : []),
              ...(production.commands
                ? [t("app.timeline.commands", { count: production.commands })]
                : []),
              ...production.formats.map(([format, count]) => `${count} ${format}`),
            ].join(" · ");
            const isRunning = attempt?.status === "running";
            const isPending = repeat === 0 && pendingId === step.id;
            const endPct = Math.min(100, ((start + duration) / total) * 100);
            const flipActivity = endPct > 52;
            const checks =
              detail?.criteria.filter((c) =>
                detail.events.some(
                  (e) => e.step === step.id && e.type === "check.started" && e.message === c.id,
                ),
              ) || [];
            return (
              <div key={attempt?.id || step.id}>
                {detours
                  .filter(
                    (d) =>
                      d.reentryStepId === step.id &&
                      (attempt?.detourNumber === d.number ||
                        (repeat === 0 &&
                          !detail?.attempts.some((a) => a.detourNumber === d.number))),
                  )
                  .map((d) => (
                    <div
                      key={`${d.seq}:${d.number}`}
                      className="mx-2 my-[3px] flex min-h-7 items-center gap-2 rounded-md bg-review-tint px-3 py-1 text-[11px] text-warning-foreground"
                    >
                      <RotateCcw size={12} className="shrink-0" />
                      <span>
                        {t("modules.runTimeline.detourRecord", {
                          number: d.number,
                          cap: d.cap,
                          step: d.reentryStepId,
                          reason: d.reason,
                        })}
                      </span>
                      <code className="ml-auto shrink-0">
                        +{Math.round(d.durationMs / 60000)} min
                      </code>
                    </div>
                  ))}
                <Button
                  data-timeline-step={step.id}
                  aria-pressed={repeat === 0 && selectedId === step.id}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                    event.preventDefault();
                    const next = Math.max(
                      0,
                      Math.min(flow.steps.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)),
                    );
                    onStep(flow.steps[next]);
                    event.currentTarget.parentElement?.parentElement
                      ?.querySelectorAll<HTMLButtonElement>("[data-timeline-step]")
                      [next]?.focus();
                  }}
                  className={`relative grid h-[54px] min-h-[54px] w-full grid-cols-[178px_minmax(0,1fr)_64px] items-center gap-[12px] rounded-none font-normal border-0 border-b border-border px-[14px] py-0 text-left max-[760px]:grid-cols-[140px_minmax(0,1fr)_54px] ${
                    repeat === 0 && selectedId === step.id
                      ? "bg-accent-tint-mid before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-primary"
                      : isRunning
                        ? "bg-info-tint before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-info hover:bg-info-tint"
                        : isPending
                          ? "bg-review-tint before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-review hover:bg-review-tint"
                          : "bg-transparent hover:bg-secondary"
                  }`}
                  onClick={() => onStep(step)}
                >
                  <span className="flex min-w-0 items-center gap-[12px]">
                    <span
                      className={`w-[16px] shrink-0 font-mono text-[9px] ${
                        repeat === 0 && selectedId === step.id
                          ? "text-accent-text"
                          : isRunning
                            ? "text-info"
                            : isPending
                              ? "text-warning-foreground"
                              : "text-muted-foreground"
                      }`}
                    >
                      {/^\d{2}$/.test(step.id) ? step.id : String(index + 1).padStart(2, "0")}
                      {repeat > 0 ? String.fromCharCode(97 + repeat) : ""}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block truncate text-[11px] leading-[15px] ${
                          (repeat === 0 && selectedId === step.id) || isRunning || isPending
                            ? "font-semibold text-foreground"
                            : "text-subtle-foreground"
                        }`}
                      >
                        {step.name}
                      </span>
                      <span
                        title={summary}
                        className="mt-[2px] line-clamp-2 whitespace-normal break-words font-mono text-[8px] leading-[11px] text-muted-foreground"
                      >
                        {summary}
                      </span>
                    </span>
                  </span>
                  <span className="relative block h-[48px] min-w-0 ">
                    {gates.map(({ event, end }) => (
                      <span
                        key={`${event.seq}-${event.at}`}
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 w-px bg-track-line"
                        style={{ left: `${clamp(end) * 100}%` }}
                      />
                    ))}
                    {gates
                      .filter(({ event }) => event.step === step.id)
                      .map(({ event, start: gateStart, end }) => (
                        <span
                          key={`wait-${event.at}`}
                          data-timeline-wait
                          title={t("app.timeline.gate")}
                          className="absolute top-[20px] h-[8px] rounded-[2px] bg-[var(--wait-band)]"
                          style={{
                            left: `${clamp(gateStart) * 100}%`,
                            width: `${Math.max(0, clamp(end) - clamp(gateStart)) * 100}%`,
                          }}
                        />
                      ))}
                    {declared && attempt && (
                      <span
                        data-timeline-contract
                        className="group/workspace-declared-bar h-[3px] top-[12px] [background:var(--contract)] rounded-[1px] absolute max-w-[100%] [&.over]:bg-warning max-[760px]:top-[18px] max-[760px]:h-[2px]"
                        style={{
                          background: over ? "var(--review)" : "var(--contract)",
                          left: `${(start / total) * 100}%`,
                          width: `${Math.max(0, Math.min(100 - (start / total) * 100, (step.budget / total) * 100))}%`,
                        }}
                      />
                    )}
                    {attempt &&
                      segments.map(([from, to]) => (
                        <span
                          key={from}
                          data-timeline-bar
                          className={
                            "group/workspace-actual-bar h-[8px] top-[20px] rounded-[2px] absolute max-w-[100%] [&.over]:[background:var(--over-budget)] [&.over]:[border:1px_solid_var(--review)] max-[760px]:top-[22px] max-[760px]:h-[5px] " +
                            (isRunning
                              ? "animate-pulse [box-shadow:0_0_0_3px_var(--info-tint)] "
                              : "") +
                            (over ? "over" : "")
                          }
                          style={{
                            background: over
                              ? "var(--over-budget)"
                              : attempt.status === "succeeded"
                                ? "var(--bar-idle)"
                                : attempt.status === "failed"
                                  ? "var(--fail)"
                                  : attempt.status === "running"
                                    ? "var(--info)"
                                    : "var(--bar-idle)",
                            border: over ? "1px solid var(--review)" : undefined,
                            left: `${clamp(from) * 100}%`,
                            width: `${Math.max(0, clamp(to) - clamp(from)) * 100}%`,
                          }}
                        />
                      ))}
                    {edits
                      .filter((event) => event.step === step.id)
                      .map((event) => (
                        <span
                          key={`edit-${event.at}`}
                          data-timeline-edit
                          title={t("app.timeline.edited")}
                          className="pointer-events-none absolute top-[14px] z-[1] h-[20px] w-[1.5px] bg-destructive"
                          style={{
                            left: `${clamp((Date.parse(event.at) - began) / 60000) * 100}%`,
                          }}
                        />
                      ))}
                    {isRunning && activity && (
                      <span
                        className={`pointer-events-none absolute top-[17px] z-[2] flex max-w-[52%] items-center gap-[5px] ${flipActivity ? "flex-row-reverse" : ""}`}
                        style={
                          flipActivity
                            ? { right: `calc(100% - ${endPct}% + 6px)` }
                            : { left: `calc(${endPct}% + 6px)` }
                        }
                      >
                        <i className="size-[5px] shrink-0 animate-pulse rounded-full bg-info" />
                        <span className="truncate rounded-[4px] bg-info-tint px-[5px] font-mono text-[8px] leading-[14px] text-info [border:1px_solid_var(--info-tint-line)]">
                          {activity}
                        </span>
                      </span>
                    )}
                  </span>
                  <span
                    className={`flex flex-col items-end gap-[3px] font-mono text-[8.5px] ${over ? "text-warning-foreground" : "text-muted-foreground"}`}
                  >
                    {isRunning ? (
                      <Pill tone="running">
                        <i className="animate-pulse" />
                        {displayValue("running", t)}
                      </Pill>
                    ) : isPending ? (
                      <Pill tone="gate">{displayValue("gate", t)}</Pill>
                    ) : (
                      <span>
                        {attempt
                          ? `${seconds(waits.length ? activeDuration : duration)}${waits.length ? ` + ${t("app.timeline.gate")}` : ""}`
                          : "—"}
                      </span>
                    )}
                    {over && (
                      <span className="text-[8px]">
                        {t("app.timeline.over", { time: seconds(activeDuration - step.budget) })}
                      </span>
                    )}
                  </span>
                </Button>
                {step.parallel && checks.length > 0 && (
                  <div
                    data-testid="parallel-conditions"
                    className="mx-px overflow-hidden bg-accent-tint-soft"
                  >
                    <Button
                      className="group/workspace-expand-group focus-visible:ring-inset [font:8px_var(--mono)] [border:0] rounded-[0] [background:var(--accent-tint-soft)] text-muted-foreground w-full justify-start p-[4px_14px_5px_46px] max-[760px]:pl-[38px] max-[760px]:whitespace-normal max-[760px]:text-left max-[760px]:leading-[1.8] [[data-theme=light]_&]:[background:var(--accent-tint-soft)]"
                      aria-expanded={expanded === step.id}
                      onClick={() => setExpanded(expanded === step.id ? null : step.id)}
                    >
                      {expanded === step.id ? (
                        <ChevronDown size={12} />
                      ) : (
                        <ChevronRight size={12} />
                      )}
                      ∥ {checks.length} {t("pages.runs.detail.acceptanceConditions")}
                    </Button>
                    {expanded === step.id && (
                      <div className="group/workspace-parallel-checks p-[0_14px_8px_46px] [background:var(--accent-tint-soft)] [&_button]:flex [&_button]:w-full [&_button]:justify-start [&_button]:[background:none] [&_button]:[border:0] [&_button]:text-[8px] [&_button]:font-mono [&_button]:p-[6px] [&_button]:gap-[10px] [&_button]:text-muted-foreground max-[760px]:pl-[25px] max-[760px]:[&_button]:text-[7px] max-[760px]:[&_button]:gap-[6px] [[data-theme=light]_&]:[background:var(--accent-tint-soft)]">
                        {checks.map((c) => {
                          const evidence = detail?.checks.find((e) => e.criterionId === c.id);
                          return (
                            <Button
                              key={c.id}
                              className="h-auto min-h-[28px] whitespace-normal focus-visible:ring-inset"
                              onClick={() => onStep(step)}
                            >
                              <span className="shrink-0">{c.id}</span>
                              <span className="min-w-0 flex-1 break-words text-left">
                                {c.description}
                              </span>
                              <Pill
                                tone={evidence ? (evidence.passed ? "pass" : "fail") : "running"}
                              >
                                {evidence
                                  ? evidence.passed
                                    ? t("modules.stepInspector.exitZero")
                                    : displayValue("failed", t)
                                  : displayValue("running", t)}
                              </Pill>
                            </Button>
                          );
                        })}
                        {!checks.length && (
                          <p
                            className={
                              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
                            }
                          >
                            {t("pages.runs.timeline.notStarted")}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>
      <footer className="flex min-h-[34px] flex-wrap items-center gap-[14px] px-[14px] py-[6px] font-mono text-[8px] text-muted-foreground">
        <span className="flex items-center gap-[5px]">
          <i className="h-[5px] w-[10px] rounded-[1px] bg-[var(--bar-idle)]" />
          {t("app.timeline.step")}
        </span>
        {runningId && (
          <span className="flex items-center gap-[5px]">
            <i className="h-[5px] w-[10px] rounded-[1px] bg-info" />
            {displayValue("running", t)}
          </span>
        )}
        <span className="flex items-center gap-[5px]">
          <i className="h-[2px] w-[10px] bg-contract" />
          {t("app.timeline.contract")}
        </span>
        <span className="flex items-center gap-[5px]">
          <i className="size-[5px] rotate-45 bg-review" />
          {t("app.timeline.gate")}
        </span>
        <span className="flex items-center gap-[5px]">
          <i className="h-[10px] w-px bg-destructive" />
          {t("app.timeline.edited")}
        </span>
        <span className="ml-auto">{t("app.timeline.keys")}</span>
      </footer>
    </section>
  );
}
