import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  FolderKanban,
  Play,
  Route,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { PageHeading } from "@/components/workspace/page";
import { taskTitle } from "@/components/workspace/task-editor";
import { Panel, Verdict } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";

export default function Page() {
  const { t } = useTranslation();
  const { projects: allProjects, store, rows, nav, start, selected } = useWorkspace();
  const projects = allProjects.filter((project) => !project.archived);
  const flows = store.flows.filter((flow) => !flow.archived);
  const [flowId, setFlowId] = useState(selected.id);
  const [projectId, setProjectId] = useState(projects[0]?.id || "");
  const project = projects.find((value) => value.id === projectId);
  const awaiting = rows.filter((run) => run.state === "awaiting_approval");
  const entries = [
    {
      key: "projects",
      icon: FolderKanban,
      count: projects.length,
      label: t("pages.home.overview.projects"),
      note: t("pages.home.overview.projectNote"),
      action: () => nav("runs"),
    },
    {
      key: "workflows",
      icon: Route,
      count: flows.length,
      label: t("app.shell.workflows"),
      note: t("pages.home.overview.workflowNote"),
      action: () => nav("workflows"),
    },
    {
      key: "agents",
      icon: Bot,
      count: store.agents.filter((agent) => !agent.archived).length,
      label: t("app.shell.agents"),
      note: t("pages.home.overview.agentNote"),
      action: () => nav("agents"),
    },
    {
      key: "runs",
      icon: Play,
      count: rows.length,
      label: t("app.shell.runs"),
      note: t("pages.home.overview.runNote"),
      action: () => nav("runs"),
    },
  ];
  return (
    <>
      <PageHeading className="gap-[5px] [&_>_p]:text-[11px] [&_>_p]:leading-[13px]">
        <h1>{t("app.shell.allProjects")}</h1>
        <p>{t("app.shell.workflowIsTheContractTheRunIsTheReceipt")}</p>
      </PageHeading>
      <div className="mb-[18px] grid grid-cols-4 gap-[12px] max-[1100px]:grid-cols-2">
        {entries.map(({ key, icon: Icon, count, label, note, action }) => (
          <Button
            key={key}
            onClick={action}
            className="h-auto min-h-[97px] min-w-0 flex-col items-start justify-start gap-[9px] rounded-[12px] border border-border bg-card px-[13px] py-[12px] text-left whitespace-normal hover:bg-secondary"
          >
            <span className="flex h-[26px] items-center gap-[8px]">
              <span className="grid size-[26px] place-items-center rounded-[7px] border border-border bg-secondary text-subtle-foreground">
                <Icon size={14} />
              </span>
              <strong className="text-[20px] font-semibold leading-[24px] tracking-[-0.4px]">
                {count}
              </strong>
            </span>
            <span className="text-[12px] font-medium leading-[14px]">{label}</span>
            <small className="font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground">
              {note}
            </small>
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,778fr)_minmax(280px,344fr)] items-start gap-[14px] max-[1000px]:grid-cols-1">
        <div className="grid min-w-0 gap-[14px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0">
          <Panel
            title={t("app.shell.needsYourAttention")}
            meta={<span className="text-warning-foreground">{awaiting.length}</span>}
          >
            {awaiting.length ? (
              awaiting.map((run) => (
                <Button
                  key={run.id}
                  onClick={() => nav("runs/" + run.id)}
                  className="h-auto min-h-[50px] w-full gap-[11px] rounded-none border-0 bg-transparent px-[16px] pt-0 pb-[14px] text-left whitespace-normal"
                >
                  <Verdict value="gate" />
                  <span className="min-w-0 flex-1 text-[12.5px] font-normal leading-[15px]">
                    {taskTitle(run.task)}
                  </span>
                  <ArrowRight size={13} />
                </Button>
              ))
            ) : (
              <p className="px-[16px] pt-[2px] pb-[16px] text-[11.5px] leading-[18px] text-muted-foreground">
                {t("app.shell.noRunNeedsYourAttention")}
              </p>
            )}
          </Panel>
          <Panel
            title={t("app.shell.recentRuns")}
            meta={t("pages.home.overview.historyNeverReRuns")}
          >
            {rows.slice(0, 4).map((run) => (
              <Button
                key={run.id}
                onClick={() => nav("runs/" + run.id)}
                className="group/workspace-run-row h-auto min-h-[52px] w-full gap-[12px] rounded-none border-0 border-t border-border bg-transparent px-[16px] py-[11px] text-left whitespace-normal [[data-mono-numerals=true]_&]:tabular-nums"
              >
                <span className="min-w-0 flex-1">
                  <b className="block text-[12.5px] font-normal leading-[15px]">
                    {taskTitle(run.task)}
                  </b>
                  <small className="mt-[2px] block font-mono text-[10px] leading-[13px] text-muted-foreground">
                    {run.project}
                  </small>
                </span>
                <Verdict value={run.verdict} />
                <ArrowUpRight size={13} />
              </Button>
            ))}
            {!rows.length && (
              <p className="px-[16px] pb-[16px] text-[11.5px] leading-[18px] text-muted-foreground">
                {t("pages.home.overview.noRecentRuns")}
              </p>
            )}
          </Panel>
        </div>
        <aside className="grid min-w-0 gap-[14px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0">
          <Panel title={t("pages.home.overview.startRun")}>
            <form
              className="grid gap-[11px] p-[5px_15px_15px]"
              onSubmit={(event) => {
                event.preventDefault();
                start(projectId || undefined, flowId);
              }}
            >
              <label className="m-0 block text-[8.5px] font-normal leading-[10px] text-muted-foreground">
                {t("pages.home.overview.workflow")}
                <NativeSelect
                  value={flowId}
                  onChange={(event) => setFlowId(event.target.value)}
                  className="mt-[4px] h-[33px] min-h-[33px] px-[10px] py-0 text-[9.5px] leading-[13px]"
                >
                  {flows.map((flow) => (
                    <option key={flow.id} value={flow.id}>
                      {flow.name} · v1.{flow.version}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="m-0 block text-[8.5px] font-normal leading-[10px] text-muted-foreground">
                {t("pages.home.overview.projects")}
                <NativeSelect
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  className="mt-[4px] h-[33px] min-h-[33px] px-[10px] py-0 text-[9.5px] leading-[13px]"
                >
                  <option value="">{t("pages.home.overview.chooseProject")}</option>
                  {projects.map((value) => (
                    <option key={value.id} value={value.id}>
                      {value.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="m-0 block text-[8.5px] font-normal leading-[10px] text-muted-foreground">
                {t("pages.home.overview.repository")}
                <Input
                  readOnly
                  value={
                    project
                      ? project.source.kind === "local"
                        ? project.source.localPath
                        : project.source.remoteUrl
                      : ""
                  }
                  placeholder={t("pages.home.overview.chooseProject")}
                  className="mt-[4px] h-[33px] min-h-[33px] px-[10px] py-0 text-[9.5px] leading-[13px]"
                />
              </label>
              <Button
                type="submit"
                variant="primary"
                disabled={!flows.length}
                className="h-[36px] w-full"
              >
                {t("pages.home.overview.continueToTask")}
                <ArrowRight size={13} />
              </Button>
            </form>
          </Panel>
          <Panel title={t("pages.home.overview.howItWorks")}>
            <div className="grid gap-[9px] px-[15px] pt-[2px] pb-[14px] text-[10.5px] leading-[15px] text-subtle-foreground">
              {["noPublishing", "approvalFirst", "evidenceFirst"].map((key) => (
                <p key={key} className="flex items-start gap-[8px]">
                  <ShieldCheck size={12} className="mt-px shrink-0 text-muted-foreground" />
                  <span>{t("pages.home.overview." + key)}</span>
                </p>
              ))}
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
