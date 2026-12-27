import { Check, Circle, Clock, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/workspace/ui";
import { displayValue } from "@/i18n";
import type { Flow, FlowStep } from "@/lib/workflow-model";
import type { RunDetail } from "@/types";

/** Approval overview: execution state stays separate from the run's acceptance verdict. */
export function RunSteps({
  flow,
  detail,
  onStep,
}: {
  flow: Flow;
  detail?: RunDetail | null;
  onStep: (step: FlowStep) => void;
}) {
  const { t } = useTranslation();
  return (
    <section
      data-testid="run-timeline"
      className="overflow-hidden rounded-[10px] border border-border bg-card"
    >
      <header className="flex h-[39px] items-center gap-[9px] px-[16px]">
        <h2 className="text-[12.5px] font-semibold leading-[15px]">
          {t("pages.workflows.editor.steps")}
        </h2>
        <span className="font-mono text-[9.5px] text-muted-foreground">{flow.steps.length}</span>
      </header>
      {flow.steps.map((step, index) => {
        const attempt = detail?.attempts.filter((item) => item.stepId === step.id).at(-1);
        const pending =
          detail?.pendingStep?.id === step.id || detail?.pendingStep?.id === "gate-" + step.id;
        const status = pending ? "waiting" : attempt?.status || "not_started";
        const finished = status === "succeeded";
        const failed = status === "failed" || status === "interrupted";
        const Icon = finished ? Check : failed ? TriangleAlert : pending ? Clock : Circle;
        const seconds = attempt?.endedAt
          ? Math.max(
              0,
              Math.round((Date.parse(attempt.endedAt) - Date.parse(attempt.startedAt)) / 1000),
            )
          : null;
        return (
          <Button
            key={step.id}
            data-timeline-step={step.id}
            onClick={() => onStep(step)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              const next = Math.max(
                0,
                Math.min(flow.steps.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)),
              );
              event.currentTarget.parentElement
                ?.querySelectorAll<HTMLButtonElement>("[data-timeline-step]")
                [next]?.focus();
            }}
            className={
              "flex h-auto min-h-[52px] w-full items-center gap-[12px] rounded-none border-0 border-t border-border px-[16px] py-[10px] text-left whitespace-normal " +
              (pending ? "bg-review-tint" : "bg-transparent hover:bg-secondary")
            }
          >
            <span className="w-[16px] shrink-0 font-mono text-[9.5px] text-muted-foreground">
              {String(index + 1).padStart(2, "0")}
            </span>
            <Icon
              size={13}
              className={
                finished
                  ? "shrink-0 text-success-foreground"
                  : pending
                    ? "shrink-0 text-warning-foreground"
                    : "shrink-0 text-muted-foreground"
              }
            />
            <span className="min-w-0 flex-1">
              <b className="block text-[12.5px] font-normal leading-[15px]">{step.name}</b>
              <small className="mt-[2px] block font-mono text-[9.5px] leading-[13px] text-muted-foreground">
                {detail?.workflow.studioSnapshot?.agents.find((agent) => agent.id === step.agentId)
                  ?.name || step.agentId}
              </small>
            </span>
            <Pill tone={pending ? "gate" : finished ? "pass" : failed ? "fail" : "muted"}>
              {displayValue(status, t)}
            </Pill>
            <span className="w-[30px] shrink-0 text-right font-mono text-[9px] text-muted-foreground">
              {seconds === null ? "—" : t("modules.runTimeline.seconds", { seconds })}
            </span>
          </Button>
        );
      })}
    </section>
  );
}
