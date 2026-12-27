import {
  Copy,
  Download,
  FileText,
  GitBranch,
  ListOrdered,
  Route,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  DefinitionList,
  PageHeading,
  SideColumn,
  WorkspaceColumns,
} from "@/components/workspace/page";
import { Panel, Pill, Verdict } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { displayValue } from "@/i18n";
import type { Agent, Flow, FlowStep } from "@/lib/workflow-model";
import { compile } from "@/lib/workflow-model";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

type Props = {
  flows: Flow[];
  agents: Agent[];
  librarySkills?: Agent["skills"];
  selected: Flow;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onStart: () => void;
  onExport: () => void;
  onNew: () => void;
  onDelete: () => void;
  onStep: (step: FlowStep) => void;
  onPromote?: () => Promise<unknown>;
};
export function FlowDetail({
  agents,
  librarySkills,
  selected: f,
  onEdit,
  onStart,
  onExport,
  onDelete,
  onStep,
  onPromote,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [promoting, setPromoting] = useState(false);
  const [error, setError] = useState("");

  const outputMapped = (step: FlowStep) =>
    step.conditionMapped ||
    step.operation === "approval" ||
    step.operation === "summary" ||
    Boolean(f.executionTemplate && f.acceptanceTemplate?.length);
  const warnings = f.steps.flatMap((s) => [
    ...(!outputMapped(s)
      ? [t("pages.workflows.detail.stepValueSOutputIsNotMappedTo", { value0: s.id })]
      : []),
    ...(s.gate && s.operation === "summary"
      ? [t("pages.workflows.detail.stepValueGatesAReadOnlyStepCheck", { value0: s.id })]
      : []),
  ]);
  return (
    <WorkspaceColumns>
      <div>
        <PageHeading className="gap-[8px] [&_>_p]:max-w-[640px]">
          <h1>
            {f.name}
            <Pill tone="accent">v1.{f.version}</Pill>
            <Pill>{displayValue(f.source, t)}</Pill>
          </h1>
          <p>{f.description}</p>
          <div
            className={
              "group/workspace-meta flex flex-wrap items-center gap-[16px] font-mono text-[9.5px] leading-[13px] text-muted-foreground [&_>_span]:flex [&_>_span]:items-center [&_>_span]:gap-[5px]"
            }
          >
            {!f.react && (
              <>
                <span>
                  <ListOrdered size={12} />
                  {f.steps.length} {t("pages.workflows.detail.steps")}
                </span>
                <span>
                  <Copy size={12} />
                  {f.steps.filter((s) => s.gate).length} {t("pages.workflows.detail.humanGates")}
                </span>
              </>
            )}
            <span>
              <ShieldCheck size={12} />
              {t("pages.workflows.detail.3VerdictRules")}
            </span>
          </div>
        </PageHeading>
        <div className="mb-5 flex flex-wrap gap-2">
          {f.react ? (
            <span className="text-xs font-medium text-accent-text">
              {t("pages.workflows.editor.react")}
            </span>
          ) : (
            <Button variant="ghost" onClick={() => navigate(`/workflows/${f.id}/detours`)}>
              {t("pages.workflows.detours.title")}
            </Button>
          )}
          {f.lifecycle === "draft" && (
            <Button
              variant="primary"
              disabled={promoting || !onPromote}
              onClick={async () => {
                setPromoting(true);
                setError("");
                try {
                  compile({ ...f, lifecycle: "promoted" }, agents, librarySkills);
                  await onPromote?.();
                } catch (error) {
                  setError((error as Error).message);
                } finally {
                  setPromoting(false);
                }
              }}
            >
              {t("pages.workflows.detours.promote")}
            </Button>
          )}
          {f.lifecycle === "draft" && (
            <span className="self-center text-xs text-muted-foreground">
              {t("pages.workflows.detours.draft")}
            </span>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        {f.react ? (
          <Panel title={t("pages.workflows.editor.react")}>
            <p className="px-4 pb-4 text-sm">{t("pages.workflows.editor.reactDescription")}</p>
          </Panel>
        ) : (
          <Panel
            title={t("pages.workflows.detail.stepsTitle")}
            meta={t("pages.workflows.detail.valueStepsRunTopToBottomNoSkipping", {
              value0: f.steps.length,
            })}
            action={
              <span className="group/workspace-accent text-accent-label group/workspace-micro font-mono text-[9px] text-muted-foreground font-normal leading-[1.6]">
                {t("pages.workflows.detail.sameRowsAsTheRun")} {warnings.length}{" "}
                {t("pages.workflows.detail.lint")}
              </span>
            }
          >
            {warnings.length > 0 && (
              <div
                className={
                  "group/workspace-warning-strip [&_>_button]:h-auto [&_>_button]:min-h-0 [background:var(--warn-bar)] text-warning-foreground flex items-center gap-[10px] p-[6px_14px] [font:8.5px_/_13px_var(--mono)] [&_>_svg]:shrink-0 [&_>_span]:[flex:1] [&_>_span]:min-w-0 [&_>_button]:[border:0] [&_>_button]:[background:none] [&_>_button]:p-[0] [&_>_button]:[font:9px_var(--mono)] [&_>_button]:text-warning-foreground max-[760px]:text-[8px] max-[760px]:items-start max-[760px]:leading-[1.8] max-[760px]:p-[11px_13px] max-[760px]:[&_>_svg]:mt-[3px] [[data-theme=light]_&]:[background:var(--warn-bar)] [[data-theme=light]_&]:[color:var(--warn-ink)] [[data-theme=light]_&_button]:[color:var(--warn-ink)]"
                }
              >
                <TriangleAlert size={12} />
                <span>
                  {warnings.length} {t("pages.workflows.detail.contractWarnings")}{" "}
                  {warnings.join(" · ")}
                </span>
                <Button onClick={onEdit}>{t("pages.workflows.detail.fix")}</Button>
              </div>
            )}
            <div
              className={
                "group/workspace-contract-header !h-[24px] !py-0 grid grid-cols-[20px_minmax(140px,_1fr)_minmax(150px,_1.1fr)_minmax(170px,_1.25fr)] gap-[9px] items-center p-[9px_14px] min-w-0 [font:8px_/_11px_var(--mono)] text-muted-foreground [letter-spacing:0.7px] h-[27px] max-[1200px]:grid-cols-[16px_minmax(130px,_1fr)_minmax(120px,_1fr)] max-[1200px]:[&_>_span:last-child]:hidden max-[1000px]:grid-cols-[20px_minmax(150px,_1fr)_minmax(160px,_1fr)_minmax(170px,_1fr)] max-[1000px]:[&_>_span:last-child]:block max-[760px]:hidden"
              }
            >
              <span />
              <span>{t("pages.workflows.detail.step")}</span>
              <span>{t("pages.workflows.detail.produces")}</span>
              <span>{t("pages.workflows.detail.gateShape")}</span>
            </div>
            {f.steps.map((s, i) => (
              <Button
                className={
                  "group/workspace-contract-row [button&]:!h-[40px] !py-0 max-[760px]:[button&]:!h-auto max-[760px]:!py-[12px] grid grid-cols-[20px_minmax(140px,_1fr)_minmax(150px,_1.1fr)_minmax(170px,_1.25fr)] gap-[9px] items-center p-[9px_14px] min-w-0 w-full [border:0] [border-top:1px_solid_var(--line)] rounded-[0] [background:none] text-left h-[44px] whitespace-normal [&_>_b]:text-[12px] [&_>_span]:min-w-0 [&_b]:font-normal [&_b]:text-[10.5px] [&_b]:block [&_b]:leading-[13px] [&_small]:block [&_small]:[font:8px_/_11px_var(--mono)] [&_small]:text-muted-foreground [&_small]:mt-[2px] [&_>_[class~='group/workspace-micro']]:text-[10px] [&_>_[class~='group/workspace-micro']]:[overflow-wrap:anywhere] [&_>_span:last-child]:text-[8px] min-[1650px]:h-[48px] max-[1200px]:grid-cols-[16px_minmax(130px,_1fr)_minmax(120px,_1fr)] max-[1200px]:[&_>_span:last-child]:hidden max-[1000px]:grid-cols-[20px_minmax(150px,_1fr)_minmax(160px,_1fr)_minmax(170px,_1fr)] max-[1000px]:[&_>_span:last-child]:block max-[760px]:grid max-[760px]:grid-cols-[20px_1fr] max-[760px]:gap-[8px] max-[760px]:h-auto max-[760px]:min-h-[70px] max-[760px]:p-[13px_14px] max-[760px]:[&_>_span:first-child]:[grid-row:1_/_4] max-[760px]:[&_>_span:first-child]:[align-self:start] max-[760px]:[&_>_span:first-child]:pt-[2px] max-[760px]:[&_>_span:nth-child(2)]:[grid-column:2] max-[760px]:[&_>_span:nth-child(3)]:[grid-column:2] max-[760px]:[&_>_span:nth-child(4)]:[grid-column:2] max-[760px]:[&_b]:text-[12px] max-[760px]:[&_small]:text-[9px] max-[760px]:[&_>_[class~='group/workspace-micro']]:text-[9px] max-[760px]:[&_>_span:last-child]:text-[9px] [button&]:h-[44px] [button&]:min-h-[32px] [[data-theme=light]_&]:border-border  max-[760px]:[button&]:h-auto" +
                  (s.parallel
                    ? "group/workspace-parallel-row [background:var(--accent-tint-soft)] [[data-theme=light]_&]:[background:var(--accent-tint-soft)] [[data-theme=light]_&]:text-foreground [[data-theme=light]_&_small]:text-subtle-foreground [[data-theme=light]_&_[class~='group/workspace-micro']]:text-subtle-foreground"
                    : "")
                }
                key={s.id}
                onClick={() => onStep(s)}
              >
                <span
                  className={
                    "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
                  }
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span>
                  <b>{s.name}</b>
                  <small>
                    {s.operation === "approval"
                      ? t("common.labels.approval")
                      : !s.agentId && ["summary", "testgen", "command"].includes(s.operation)
                        ? t("pages.workflows.detail.localRuntime")
                        : agents.find((a) => a.id === s.agentId)?.name ||
                          t("pages.workflows.detail.missingAgent")}
                  </small>
                </span>
                <span
                  className={
                    "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
                  }
                >
                  {s.produces}
                </span>
                <span
                  className={
                    "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
                  }
                >
                  {s.gate ? (
                    <span className="group/workspace-yellow text-warning-foreground">
                      {t("pages.workflows.detail.approve")}{" "}
                      {s.operation === "testgen"
                        ? t("pages.workflows.detail.approveCommands")
                        : t("pages.workflows.detail.approvePlan")}
                    </span>
                  ) : s.parallel ? (
                    <span className="group/workspace-accent text-accent-label">
                      {t("pages.workflows.detail.declaredParallelChecks")}
                    </span>
                  ) : !outputMapped(s) ? (
                    <span className="group/workspace-yellow text-warning-foreground">
                      {t("pages.workflows.detail.outputNotMapped")}
                    </span>
                  ) : (
                    "—"
                  )}
                </span>
              </Button>
            ))}
            <div
              className={
                "group/workspace-panel-foot min-h-[28px] min-[761px]:!py-[7px] min-[761px]:text-[8px] min-[761px]:leading-[13px] flex items-center justify-between gap-[8px] [background:var(--head-bg)] [border-top:1px_solid_var(--line)] p-[9px_14px] [font:9.5px_/_1.5_var(--mono)] text-muted-foreground max-[760px]:text-[9px] max-[760px]:leading-[1.8] [[data-theme=light]_&]:[background:var(--head-bg)]"
              }
            >
              {t("pages.workflows.detail.rowsNeverReorderParallelIsADeclaredGroupInside")}
            </div>
          </Panel>
        )}
        <Panel
          title={t("pages.workflows.detail.howARunEarnsAVerdict")}
          meta={t("pages.workflows.detail.definedHereNotByTheModel")}
        >
          <div className="group/workspace-verdict-rules p-[0_16px_12px] [&_>_div]:flex [&_>_div]:items-center [&_>_div]:gap-[10px] [&_>_div]:p-[5px_0] [&_>_div]:text-[10px] [&_>_div]:text-subtle-foreground [&_[class~='group/workspace-pill']]:[min-width:58px] [&_[class~='group/workspace-pill']]:justify-center [&_[class~='group/workspace-pill']]:text-[8px] max-[760px]:[&_>_div]:items-start max-[760px]:[&_>_div]:text-[10px] max-[760px]:[&_>_div]:leading-[1.7] max-[760px]:[&_>_div]:gap-[8px] max-[760px]:[&_[class~='group/workspace-pill']]:shrink-0">
            {[
              ["pass", t("pages.workflows.detail.everyRequiredConditionHasValidEvidenceFromThe")],
              ["fail", t("pages.workflows.detail.atLeastOneRequiredCheckRanAndFailed")],
              [
                "review",
                t("pages.workflows.detail.evidenceMissingStaleConflictingOrTheCommandCould"),
              ],
            ].map(([v, t]) => (
              <div key={v}>
                <Verdict value={v} />
                <span>{t}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title={t("pages.workflows.detail.aRunNeedsFromYou")}
          meta={t("pages.workflows.detail.projectAndRepoAreChosenPerRun")}
        >
          <div className="group/workspace-three-tiles grid grid-cols-[repeat(3,_1fr)] gap-[7px] m-[0_15px_13px] [&_>_div]:bg-secondary [&_>_div]:p-[10px] [&_>_div]:rounded-[7px] [&_b]:flex [&_b]:items-center [&_b]:gap-[6px] [&_b]:text-[10.5px] [&_b]:font-normal [&_b_svg]:text-muted-foreground [&_small]:block [&_small]:[font:8px_var(--mono)] [&_small]:text-muted-foreground [&_small]:mt-[6px] max-[760px]:grid-cols-[1fr] max-[760px]:gap-[7px] max-[760px]:[&_>_div]:p-[11px] max-[760px]:[&_small]:text-[9px] [[data-theme=light]_&_small]:text-subtle-foreground">
            {[
              [
                FileText,
                t("pages.workflows.detail.taskLabel"),
                t("pages.workflows.detail.oneBugOneGoal"),
              ],
              [
                ListOrdered,
                t("pages.workflows.detail.acceptanceLabel"),
                t("pages.workflows.detail.conditionsYouConfirm"),
              ],
              [
                ShieldCheck,
                t("pages.workflows.detail.approvalLabel"),
                t("pages.workflows.detail.forCommandsWithSideEffects"),
              ],
            ].map(([Icon, title, note]) => {
              const I = Icon as typeof FileText;
              return (
                <div key={String(title)}>
                  <b>
                    <I size={12} />
                    {String(title)}
                  </b>
                  <small>{String(note)}</small>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
      <SideColumn>
        <Panel title={t("pages.workflows.detail.versionSource")}>
          <DefinitionList>
            <dt>{t("pages.workflows.detail.version")}</dt>
            <dd>v1.{f.version}</dd>
            <dt>{t("pages.workflows.detail.source")}</dt>
            <dd>{displayValue(f.source, t)}</dd>
            <dt>{t("pages.workflows.detail.snapshots")}</dt>
            <dd>{t("pages.workflows.detail.frozenWhenARunStarts")}</dd>
          </DefinitionList>
          <div className="group/workspace-inline-note flex items-start gap-[8px] text-subtle-foreground bg-secondary [border:1px_solid_var(--line)] rounded-[7px] p-[10px] text-[10px] leading-[1.7] m-[12px_0] [&_>_svg]:shrink-0 [&_>_svg]:mt-[2px] [&_>_svg]:text-muted-foreground">
            <GitBranch size={13} />
            {t("pages.workflows.detail.editingCreatesV1")}
            {f.version + 1}{" "}
            {t("pages.workflows.detail.runsAlreadyStartedKeepTheirOriginalSnapshot")}
          </div>
        </Panel>
        <Panel
          title={t("pages.workflows.detail.agents")}
          meta={t("pages.workflows.detail.codexLocal")}
        >
          <div className="group/workspace-agent-links p-[4px_15px] [&_>_div]:flex [&_>_div]:items-center [&_>_div]:gap-[8px] [&_>_div]:m-[9px_0] [&_>_div]:text-muted-foreground [&_b]:[font:9px_var(--mono)] [&_b]:text-subtle-foreground [&_b]:font-normal [&_small]:[font:8px_var(--mono)]">
            {(f.react
              ? agents.filter((a) => !a.archived).map((a) => a.id)
              : [...new Set(f.steps.map((s) => s.agentId).filter(Boolean))]
            ).map((id) => {
              const a = agents.find((a) => a.id === id);
              return (
                <div key={id}>
                  <Users size={12} />
                  <b>{a?.name || id}</b>
                  <small>{a?.tools.join(", ") || t("pages.workflows.detail.noTools")}</small>
                </div>
              );
            })}
          </div>
          <p
            className={
              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
            }
          >
            {f.react
              ? t("pages.workflows.editor.reactHint")
              : t(
                  "pages.workflows.detail.stepsBorrowDeclaredContractsTheLocalRuntimeSupportsBuilt",
                )}
          </p>
        </Panel>
        <Panel title={t("pages.workflows.detail.copies")}>
          <p className="px-[15px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground">
            {t("pages.workflows.detail.copiesNote")}
          </p>
          {f.provenance && (
            <DefinitionList>
              <dt>{t("pages.workflows.detail.source")}</dt>
              <dd>
                {f.provenance.sourceWorkflowId} · v1.{f.provenance.sourceRevision}
              </dd>
            </DefinitionList>
          )}
        </Panel>
        <Panel title={t("pages.workflows.detail.moveThisMethod")}>
          <p
            className={
              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
            }
          >
            {t("pages.workflows.detail.exportTheWorkflowWithItsBoundAgentsProjectPaths")}
          </p>
          <div className="group/workspace-side-buttons flex flex-col gap-[8px] p-[8px_15px_15px] [&_button]:justify-start [&_button]:text-[10px]">
            <Button onClick={onExport}>
              <Download size={13} />
              {t("pages.workflows.detail.exportFlow")}
            </Button>
            <Button disabled={f.lifecycle === "draft"} onClick={onStart}>
              <Route size={13} />
              {t("pages.workflows.detail.startRun")}
            </Button>
          </div>
        </Panel>
        <Button variant="workspaceDangerLink" onClick={onDelete}>
          <Trash2 size={13} />
          {t("pages.workflows.detail.deleteWorkflow")}
        </Button>
      </SideColumn>
    </WorkspaceColumns>
  );
}
export default function Page() {
  const { setDrawer } = useWorkspaceUiStore(useShallow((s) => ({ setDrawer: s.setDrawer })));

  const { store, selected, nav, start, open, newFlow, id, saveFlow } = useWorkspace();
  return (
    <FlowDetail
      flows={store.flows}
      agents={store.agents}
      librarySkills={store.skills}
      selected={selected}
      onSelect={(id) => nav("workflows/" + id)}
      onEdit={() => nav("workflows/" + id + "/edit")}
      onStart={() => start()}
      onExport={() => open("export")}
      onNew={newFlow}
      onDelete={() => open("delete-flow")}
      onStep={setDrawer}
      onPromote={() => saveFlow({ ...selected, lifecycle: "promoted" })}
    />
  );
}
