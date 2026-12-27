import { Check, CheckCheck, CircleHelp, ShieldCheck, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { summarizeVerification } from "@/lib/verification-plan";

/** Live counts use only selected conditions and checks that will actually enter the frozen request. */
export function VerificationPlan({ plan }: { plan: ReturnType<typeof summarizeVerification> }) {
  const { t } = useTranslation();
  const tr = (key: string, values?: Record<string, number>) =>
    t(`pages.runs.planUi.${key}`, values || {});
  const initial = !plan.criteria.length;
  const Icon = initial ? CircleHelp : plan.uncovered ? TriangleAlert : ShieldCheck;
  return (
    <section
      data-testid="verification-plan"
      className="rounded-[12px] border border-border bg-card p-[15px]"
    >
      <div className="mb-[10px] flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[12px] font-semibold">{tr("title")}</h2>
        <span
          className={`inline-flex items-center gap-1 rounded-[4px] px-[7px] py-[4px] text-[10px] ${initial ? "bg-muted text-muted-foreground" : plan.uncovered ? "bg-warn-tint text-warning-foreground" : "bg-pass-tint text-success-foreground"}`}
        >
          <Icon size={10} />
          {initial
            ? tr("notSuggested")
            : plan.uncovered
              ? tr("uncoveredCount", { count: plan.uncovered })
              : tr("fullyCovered")}
        </span>
      </div>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-[10px] text-[11px] leading-[13px] [&_dt]:text-muted-foreground [&_dd]:text-right [&_dd]:font-mono [&_dd]:text-[10px]">
        <dt>
          <span className="max-[760px]:hidden">{tr("criteria")}</span>
          <span className="hidden max-[760px]:inline">{tr("acceptanceSummary")}</span>
        </dt>
        <dd>
          {initial
            ? tr("noneYet")
            : tr("criteriaCount", {
                count: plan.criteria.length,
                required: plan.criteria.filter((c) => c.required).length,
              })}
        </dd>
        <dt>{tr("commandsSummary")}</dt>
        <dd>{tr("plannedCount", { count: plan.verificationCommands })}</dd>
        <dt>{tr("project")}</dt>
        <dd>{tr("selectedCount", { count: plan.project.length })}</dd>
        <dt>{tr("manual")}</dt>
        <dd>{plan.manual.length}</dd>
      </dl>
      <p
        className={`mt-[10px] flex items-start gap-[6px] border-t border-border pt-[9px] text-[10.5px] leading-[14px] ${initial ? "text-muted-foreground" : plan.uncovered ? "text-warning-foreground" : "text-success-foreground"}`}
      >
        <CheckCheck size={11} className="mt-[1px] shrink-0" />
        {initial
          ? tr("startHint")
          : tr("coverageCount", { count: plan.covered.length, total: plan.criteria.length })}
      </p>
      {!initial && !plan.uncovered && (
        <span className="sr-only">
          <Check />
          {tr("coverageIsPlan")}
        </span>
      )}
    </section>
  );
}
