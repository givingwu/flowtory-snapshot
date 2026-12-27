import { ArrowUpRight, Copy, Download, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  compactMenuClass,
  compactMenuItemClass,
  compactMenuSeparatorClass,
  compactMenuTriggerClass,
} from "@/components/workspace/compact-menu";
import { PageHeading, WorkspaceTable } from "@/components/workspace/page";
import { Empty, Panel } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import type { Flow } from "@/lib/workflow-model";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
import type { Run } from "@/types";
export function FlowList({
  flows,
  onSelect,
  onNew,
  onImport,
  onDelete,
  onEdit,
  onCopy,
  runs,
}: {
  flows: Flow[];
  runs?: Run[];
  onDelete?: (id: string) => void;
  onEdit?: (id: string) => void;
  onCopy?: (id: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
}) {
  const { t, i18n } = useTranslation();

  const [filter, setFilter] = useState("all"),
    [search, setSearch] = useState("");
  const visible = flows.filter(
    (f) =>
      !f.archived &&
      f.name.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" || (filter === "mine" ? f.source === "local" : f.source !== "local")),
  );
  return (
    <>
      <PageHeading className="mb-[16px]">
        <h1>{t("pages.workflows.list.workflows")}</h1>
        <p>{t("pages.workflows.list.definitionsYouCanRunInAnyProjectEditingMakes")}</p>
      </PageHeading>
      <div className="group/workspace-toolbar mb-[16px] flex min-h-[24px] flex-wrap items-end gap-[12px] [&_>_input]:ml-auto max-[760px]:[&_>_input]:ml-0 max-[760px]:[&_>_input]:max-w-none max-[760px]:[&_>_input]:flex-1">
        <div className="group/workspace-tabs flex items-end gap-[22px] [&_button]:h-[24px] [&_button]:gap-[6px] [&_button]:rounded-none [&_button]:border-0 [&_button]:bg-transparent [&_button]:p-0 [&_button]:text-[12.5px] [&_button]:font-normal [&_button]:text-muted-foreground [&_button.active]:border-b-2 [&_button.active]:border-primary [&_button.active]:font-semibold [&_button.active]:text-foreground [&_button_>_span]:font-mono [&_button_>_span]:text-[9.5px]">
          <Button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
            {t("pages.workflows.list.all")}
            <span>{flows.filter((f) => !f.archived).length}</span>
          </Button>
          <Button className={filter === "mine" ? "active" : ""} onClick={() => setFilter("mine")}>
            {t("pages.workflows.list.mine")}{" "}
            <span>{flows.filter((f) => f.source === "local" && !f.archived).length}</span>
          </Button>
          <Button
            className={filter === "imported" ? "active" : ""}
            onClick={() => setFilter("imported")}
          >
            {t("pages.workflows.list.fromTemplates")}
            <span>{flows.filter((flow) => !flow.archived && flow.source !== "local").length}</span>
          </Button>
        </div>
        <Input
          className="mt-0 h-[24px] min-h-0 max-w-[220px] py-0 text-[11px]"
          aria-label={t("pages.workflows.list.searchWorkflows")}
          placeholder={t("pages.workflows.list.searchWorkflowsPlaceholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button className="h-[24px] px-[8px] text-[11px]" onClick={onImport}>
          <Download size={13} />
          {t("pages.workflows.list.importFlow")}
        </Button>
      </div>
      <Panel>
        <div className="group/workspace-table-scroll overflow-x-auto" data-testid="workflow-table">
          <WorkspaceTable className="min-w-[900px] table-fixed [&_th]:h-[31px] [&_th]:bg-secondary [&_th]:py-[10px] [&_th]:text-[8.5px] [&_th]:leading-[11px] [&_th]:tracking-[0.5px] [&_td]:px-[16px] [&_td]:py-[12px] [&_td]:text-[9.5px] [&_td]:leading-[13px] [&_tbody_tr]:h-[55px]">
            <colgroup>
              <col />
              <col className="w-[64px]" />
              <col className="w-[140px]" />
              <col className="w-[56px]" />
              <col className="w-[60px]" />
              <col className="w-[100px]" />
              <col className="w-[124px]" />
            </colgroup>
            <thead>
              <tr>
                <th>{t("pages.workflows.list.workflow")}</th>
                <th>{t("pages.workflows.list.version")}</th>
                <th>{t("pages.workflows.list.stepsColumn")}</th>
                <th>{t("pages.workflows.list.runs")}</th>
                <th>{t("pages.workflows.list.pass")}</th>
                <th>{t("pages.workflows.list.updated")}</th>
                <th>
                  <span className="sr-only">{t("pages.workflows.list.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => {
                const usage = runs?.filter((run) => run.templateId === f.id);
                const finished = usage?.filter((run) => run.endedAt);
                const passRate = finished?.length
                  ? Math.round(
                      (finished.filter((run) => run.outcome === "pass").length / finished.length) *
                        100,
                    )
                  : null;
                const updated = f.updatedAt ? Date.parse(f.updatedAt) : Number.NaN;
                // Relative dates use the saved definition timestamp, never the latest Run timestamp.
                const relativeUpdated = Number.isFinite(updated)
                  ? new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(
                      -Math.floor(Math.max(0, Date.now() - updated) / 86400000),
                      "day",
                    )
                  : "—";
                return (
                  <tr
                    key={f.id}
                    data-workflow-id={f.id}
                    className="group/workflow hover:bg-secondary focus-within:bg-secondary"
                  >
                    <td>
                      <Button
                        className={
                          "group/workspace-row-link flex h-auto min-h-0 w-full items-center justify-start [border:0] [background:transparent] p-0 text-left [&_b]:flex [&_b]:items-center [&_b]:gap-[7px] [&_b]:text-[13px] [&_b]:font-medium [&_b]:leading-[16px] [&_small]:mt-[3px] [&_small]:block [&_small]:truncate [&_small]:font-mono [&_small]:text-[9px] [&_small]:font-normal [&_small]:leading-[12px] [&_small]:text-muted-foreground"
                        }
                        aria-label={t("pages.workflows.list.openWorkflow", { name: f.name })}
                        onClick={() => onSelect(f.id)}
                      >
                        <span className="min-w-0">
                          <b>
                            {f.name}
                            {f.source !== "local" && (
                              <span className="inline-flex h-[19px] items-center rounded bg-accent-tint px-1.5 font-mono text-[8.5px] font-normal text-accent-label">
                                {t("pages.workflows.list.template")}
                              </span>
                            )}
                          </b>
                          <small>
                            {t(
                              f.source === "local"
                                ? "pages.workflows.list.yourDefinition"
                                : "pages.workflows.list.copiedDefinition",
                              { source: f.source },
                            )}
                          </small>
                        </span>
                      </Button>
                    </td>
                    <td className="group/workspace-mono font-mono">v1.{f.version}</td>
                    <td className="group/workspace-mono font-mono">
                      {f.react ? (
                        t("pages.workflows.editor.react")
                      ) : (
                        <>
                          {f.steps.length} {t("pages.workflows.list.steps")}{" "}
                          {f.steps.filter((s) => s.gate).length} {t("pages.workflows.list.gates")}
                        </>
                      )}
                    </td>
                    <td className="font-mono">{usage?.length ?? "—"}</td>
                    <td
                      className={
                        "font-mono " +
                        (passRate === null
                          ? "text-muted-foreground"
                          : passRate >= 80
                            ? "text-success-foreground"
                            : "text-warning-foreground")
                      }
                    >
                      {passRate === null ? "—" : `${passRate}%`}
                    </td>
                    <td
                      className="font-mono text-muted-foreground"
                      title={
                        Number.isFinite(updated)
                          ? new Date(updated).toLocaleString(i18n.language)
                          : undefined
                      }
                    >
                      {relativeUpdated}
                    </td>
                    <td>
                      <div
                        data-testid="workflow-actions"
                        className="flex h-[26px] w-[92px] items-center justify-end gap-[6px] opacity-0 pointer-events-none transition-opacity group-hover/workflow:opacity-100 group-hover/workflow:pointer-events-auto group-focus-within/workflow:opacity-100 group-focus-within/workflow:pointer-events-auto has-[[data-state=open]]:opacity-100 has-[[data-state=open]]:pointer-events-auto [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto"
                      >
                        <Button
                          variant="workspaceIcon"
                          className="size-[26px] min-h-0 rounded-[6px] p-0"
                          title={t("pages.workflows.list.openWorkflow", { name: f.name })}
                          aria-label={t("pages.workflows.list.openWorkflow", { name: f.name })}
                          onClick={() => onSelect(f.id)}
                        >
                          <ArrowUpRight className="size-3" />
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              className={compactMenuTriggerClass}
                              aria-label={t("pages.workflows.list.moreNamed", { name: f.name })}
                            >
                              <MoreHorizontal className="size-3" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className={compactMenuClass}>
                            {onEdit && (
                              <DropdownMenuItem
                                className={compactMenuItemClass}
                                onSelect={() => onEdit(f.id)}
                              >
                                <Pencil />
                                <span className="truncate">{t("pages.workflows.list.edit")}</span>
                              </DropdownMenuItem>
                            )}
                            {onCopy && (
                              <DropdownMenuItem
                                className={compactMenuItemClass}
                                onSelect={() => onCopy(f.id)}
                              >
                                <Copy />
                                <span className="truncate">{t("pages.workflows.list.copy")}</span>
                              </DropdownMenuItem>
                            )}
                            {onDelete && (
                              <>
                                <DropdownMenuSeparator className={compactMenuSeparatorClass} />
                                <DropdownMenuItem
                                  variant="destructive"
                                  className={compactMenuItemClass}
                                  onSelect={() => onDelete(f.id)}
                                >
                                  <Trash2 />
                                  <span className="truncate">
                                    {t("pages.workflows.list.delete")}
                                  </span>
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </WorkspaceTable>
        </div>
        {!visible.length && (
          <Empty
            title={t("pages.workflows.list.noWorkflowsHereYet")}
            description={t("pages.workflows.list.defineAMethodBindItsAgentsThenRunIt")}
            action={
              <Button onClick={onNew}>
                <Plus size={14} />
                {t("pages.workflows.list.newWorkflow")}
              </Button>
            }
          />
        )}
        <Button
          className={
            "group/workspace-table-add flex min-h-[40px] w-full justify-start gap-[8px] rounded-none border-0 border-t border-border bg-transparent px-[16px] py-[11px] text-[11.5px] font-normal leading-[17px] text-subtle-foreground max-[760px]:whitespace-normal max-[760px]:text-left"
          }
          onClick={onNew}
        >
          <Plus size={14} />
          {t("pages.workflows.list.newWorkflowStartWithABlankMethodOrCopy")}
        </Button>
      </Panel>
      <div className="group/workspace-two-col mt-[16px] grid grid-cols-2 gap-[12px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0 max-[760px]:grid-cols-1">
        <Panel
          title={t("pages.workflows.list.editingMakesAVersion")}
          className="[&_ul]:text-[9.5px] [&_ul]:leading-[13px] [&_li_+_li]:mt-[7px]"
        >
          <ul>
            <li>{t("pages.workflows.list.createsANewVersionKeepsHistoryReadable")}</li>
            <li>{t("pages.workflows.list.runningRunsKeepTheirFrozenSnapshot")}</li>
            <li>{t("pages.workflows.list.copiesNeverSyncBackAutomatically")}</li>
          </ul>
        </Panel>
        <Panel
          title={t("pages.workflows.list.everyRunPins")}
          className="[&_ul]:text-[9.5px] [&_ul]:leading-[13px] [&_li_+_li]:mt-[7px]"
        >
          <ul>
            <li>{t("pages.workflows.list.stepOrderAndAgentContracts")}</li>
            <li>{t("pages.workflows.list.gateConditionsAndApprovedCommands")}</li>
            <li>{t("pages.workflows.list.verificationAndVerdictRules")}</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
export default function Page() {
  const { t } = useTranslation();
  const { setChosenFlow } = useWorkspaceUiStore(
    useShallow((s) => ({ setChosenFlow: s.setChosenFlow })),
  );

  const { store, nav, newFlow, fileRef, open, createFlow, runsQuery } = useWorkspace();
  return (
    <FlowList
      flows={store.flows}
      runs={runsQuery.isSuccess ? runsQuery.data.runs : undefined}
      onEdit={(id) => {
        setChosenFlow(id);
        nav("workflows/" + id + "/edit");
      }}
      onDelete={(id) => {
        setChosenFlow(id);
        open("delete-flow");
      }}
      onCopy={(id) => {
        const flow = store.flows.find((f) => f.id === id);
        if (flow) createFlow(t("pages.workflows.list.copyName", { name: flow.name }), id);
      }}
      onSelect={(id) => {
        setChosenFlow(id);
        nav("workflows/" + id);
      }}
      onNew={newFlow}
      onImport={() => fileRef.current?.click()}
    />
  );
}
