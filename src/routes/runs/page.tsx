import { ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/workspace/page";
import { taskTitle } from "@/components/workspace/task-editor";
import { Empty, Panel, Verdict } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { summarizeRuns } from "@/lib/metrics";
import type { RunRow } from "@/lib/run-types";
import type { Project } from "@/lib/workflow-model";
export function RunList({
  runs,
  projects,
  onOpen,
  onNew,
}: {
  runs: RunRow[];
  projects: Project[];
  onOpen: (id: string) => void;
  onNew: (project?: string) => void;
}) {
  const { t } = useTranslation();

  const metrics = summarizeRuns(runs);
  return (
    <>
      <PageHeading>
        <h1>{t("pages.runs.list.runs")}</h1>
        <p>{t("pages.runs.list.everyFinishedRunKeepsItsSnapshotVerdictEvidenceAnd")}</p>
      </PageHeading>
      <div
        className={
          "group/workspace-metric-grid mb-[18px] grid grid-cols-3 gap-[12px] max-[760px]:grid-cols-1"
        }
      >
        {[
          [
            t("pages.runs.list.validationPassRate"),
            metrics.passRate === null ? "—" : Math.round(metrics.passRate * 100) + "%",
            t("pages.runs.list.valuePassValueFinishedRuns", {
              value0: metrics.passed,
              value1: metrics.completed,
            }),
          ],
          [
            t("pages.runs.list.humanTimePerPass"),
            metrics.humanMinutesPerPass === null
              ? "—"
              : metrics.humanMinutesPerPass.toFixed(1) + "m",
            t("pages.runs.effort.metricScope", { count: metrics.missingHumanTime }),
          ],
          [
            t("pages.runs.list.independentReuse"),
            String(metrics.independentTeams),
            t("pages.runs.effort.declared"),
          ],
        ].map(([t, n, d]) => (
          <section
            className={
              "group/workspace-metric min-w-0 rounded-[12px] border border-border bg-card px-[15px] py-[12px] [&_small]:font-mono [&_small]:text-[9.5px] [&_small]:leading-[13px] [&_small]:tracking-[0.6px] [&_small]:text-muted-foreground [&_strong]:my-[4px] [&_strong]:block [&_strong]:text-[24px] [&_strong]:font-semibold [&_strong]:leading-[29px] [&_strong]:tracking-[-0.5px] [&_p]:text-[10px] [&_p]:leading-[14px] [&_p]:text-muted-foreground"
            }
            key={t}
          >
            <small>{t}</small>
            <strong>{n}</strong>
            <p>{d}</p>
          </section>
        ))}
      </div>
      {projects.map((p) => {
        const items = runs.filter((r) => r.project === p.id);
        return (
          <Panel
            key={p.id}
            title={p.name}
            meta={
              (p.source.kind === "local" ? p.source.localPath : p.source.remoteUrl) ||
              t("pages.runs.list.noTargetRepository")
            }
            action={
              !p.archived && (
                <Button variant="workspaceText" onClick={() => onNew(p.id)}>
                  <Plus size={12} />
                  {t("pages.runs.list.newRun")}
                </Button>
              )
            }
          >
            {items.length ? (
              items.map((r) => (
                <Button
                  className={
                    "group/workspace-run-row flex min-h-[52px] w-full items-center gap-[12px] rounded-none border-0 border-t border-border bg-transparent px-[16px] py-[11px] text-left [&_>_span:nth-child(2)]:min-w-0 [&_>_span:nth-child(2)]:flex-1 [&_>_span:first-child:not([class~='group/workspace-dot'])]:min-w-0 [&_>_span:first-child:not([class~='group/workspace-dot'])]:flex-1 [&_b]:whitespace-normal [&_b]:text-[12.5px] [&_b]:font-normal [&_b]:leading-[15px] [&_small]:mt-[2px] [&_small]:block [&_small]:font-mono [&_small]:text-[10px] [&_small]:leading-[13px] [&_small]:text-muted-foreground [&_[class~='group/workspace-pill']]:shrink-0 [[data-mono-numerals=true]_&]:tabular-nums max-[760px]:grid max-[760px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[760px]:gap-[10px] max-[760px]:[&_>_[class~='group/workspace-micro']]:hidden max-[760px]:[&_>_[class~='group/workspace-pill']]:col-start-3 max-[760px]:[&_>_svg:last-child]:hidden max-[760px]:[&_>_span:first-child:not([class~='group/workspace-dot'])]:col-span-2"
                  }
                  key={r.id}
                  onClick={() => onOpen(r.id)}
                >
                  <span
                    className={
                      "group/workspace-dot inline-block w-[5px] h-[5px] rounded-full bg-muted-foreground shrink-0 [&.pass]:bg-success [&.review]:bg-warning [&.gate]:bg-warning [&.awaiting_approval]:bg-warning [&.fail]:bg-destructive [&.running]:bg-info " +
                      r.verdict
                    }
                  />
                  <span>
                    <b>{taskTitle(r.task)}</b>
                    <small>
                      #{r.id.replace("run-", "").slice(0, 8).toUpperCase()}{" "}
                      {t(
                        r.runKind === "ad-hoc"
                          ? "pages.runs.methods.adHoc"
                          : "pages.runs.methods.fromWorkflow",
                      )}
                    </small>
                  </span>
                  <Verdict value={r.verdict} />
                  <span
                    className={
                      "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    {r.progress}
                  </span>
                  <span
                    className={
                      "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    {r.time}
                  </span>
                  <ChevronRight size={13} />
                </Button>
              ))
            ) : (
              <p
                className={
                  "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
                }
              >
                {t("pages.runs.list.noRunsInThisProjectYet")}
              </p>
            )}
          </Panel>
        );
      })}
      {!projects.length && (
        <Empty
          title={t("pages.runs.list.startWithAProject")}
          description={t("pages.runs.list.bindALocalGitRepositoryThenChooseAWorkflow")}
          action={
            <Button variant="primary" onClick={() => onNew()}>
              <Plus size={13} />
              {t("pages.runs.list.newRun")}
            </Button>
          }
        />
      )}
      <div className="group/workspace-bottom-note flex items-start gap-[8px] text-[10px] leading-[1.8] text-muted-foreground m-[18px_0] [&_>_svg]:shrink-0 [&_>_svg]:mt-[3px]">
        <ShieldCheck size={13} />
        {t("pages.runs.list.runsStillExecutingCancelledBeforeStartAndSimulatedDemos")}
      </div>
    </>
  );
}
export default function Page() {
  const [searchParams] = useSearchParams();
  const projectFilter = searchParams.get("project") || "";
  const { rows, historyProjects, nav, start } = useWorkspace();
  return (
    <RunList
      runs={projectFilter ? rows.filter((r) => r.project === projectFilter) : rows}
      projects={
        projectFilter ? historyProjects.filter((p) => p.id === projectFilter) : historyProjects
      }
      onOpen={(id) => nav("runs/" + id)}
      onNew={start}
    />
  );
}
