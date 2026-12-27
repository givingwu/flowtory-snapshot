import { Check, Download, FileText, ShieldCheck, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, saveFile } from "@/components/workspace/ui";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { exportBundle } from "@/lib/workflow-model";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

/** Preview the actual JSON bundle; counts are derived from its current mode. */
export function WorkflowExport({ context }: { context: WorkspaceContext }) {
  const { t } = useTranslation();
  const { selected, store, exportMode, setExportMode } = context;
  const setError = useWorkspaceUiStore((s) => s.setError);
  const ids = [...new Set(selected.steps.map((step) => step.agentId).filter(Boolean))];
  const bound = store.agents.filter((agent) => ids.includes(agent.id));
  const missing = ids.filter((id) => !bound.some((agent) => agent.id === id && !agent.archived));
  const filename = `${selected.name.toLowerCase().replace(/\s+/g, "-")}.flow`;
  return (
    <div className="grid min-h-[540px] grid-cols-[minmax(0,548fr)_minmax(0,300fr)] gap-[16px] p-[14px_18px] max-[760px]:grid-cols-1">
      <div className="min-w-0 space-y-[12px]">
        <p className="text-[11px] leading-[18px] text-subtle-foreground">
          {t("app.shell.aWorkflowAloneIsNotRunnableItsStepsBorrow")}
        </p>
        <Panel
          title={t("app.shell.inTheBundle")}
          meta={t("pages.workflows.export.agentCount", {
            count: exportMode === "bundle" ? bound.length : 0,
          })}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-[12px] px-[16px] pb-[14px] text-[11px] [&_dd]:text-[10px] [&_dd]:text-muted-foreground">
            <dt>workflow</dt>
            <dd>
              {t("pages.workflows.export.steps", {
                count: selected.steps.length,
                gates: selected.steps.filter((step) => step.gate).length,
              })}
            </dd>
            <dt>agents[]</dt>
            <dd>
              {exportMode === "bundle"
                ? bound.map((agent) => agent.name).join(", ")
                : t("pages.workflows.export.references")}
            </dd>
            <dt>{t("pages.workflows.export.boundaries")}</dt>
            <dd>{t("pages.workflows.export.boundariesNote")}</dd>
            <dt>manifest</dt>
            <dd>{t("app.shell.formatModeRequiredAgentIds")}</dd>
          </dl>
        </Panel>
        <Panel title={t("pages.workflows.export.checked")}>
          <div className="grid gap-[10px] px-[16px] pb-[14px] text-[10px] text-subtle-foreground">
            <p className="flex gap-[8px]">
              {missing.length ? (
                <TriangleAlert size={13} />
              ) : (
                <Check size={13} className="text-success-foreground" />
              )}
              {t(
                missing.length
                  ? "pages.workflows.export.missing"
                  : "pages.workflows.export.complete",
                { count: missing.length, steps: selected.steps.length, agents: bound.length },
              )}
            </p>
            <p className="flex gap-[8px]">
              <ShieldCheck size={13} className="shrink-0" />
              {t("pages.workflows.export.reviewSecrets")}
            </p>
            <p className="flex gap-[8px]">
              <TriangleAlert size={13} className="shrink-0 text-warning-foreground" />
              {t("pages.workflows.export.dependencies")}
            </p>
          </div>
        </Panel>
        <fieldset className="flex flex-wrap gap-[8px]">
          <legend className="sr-only">{t("pages.workflows.export.mode")}</legend>
          {(["bundle", "references", "workflow"] as const).map((mode, index) => (
            <label
              key={mode}
              className="flex items-center gap-[5px] rounded-[5px] border border-border p-[6px] text-[9px] has-[:checked]:bg-accent-tint has-[:checked]:text-accent-label"
            >
              <Input
                type="radio"
                name="export-mode"
                checked={exportMode === mode}
                onChange={() => setExportMode(mode)}
                className="size-[12px] min-h-0"
              />
              {
                [
                  t("app.shell.bundleAgentsSelfContained"),
                  t("app.shell.referenceByAgentId"),
                  t("app.shell.workflowOnlyImportWarns"),
                ][index]
              }
            </label>
          ))}
        </fieldset>
      </div>
      <div className="flex min-w-0 flex-col gap-[10px]">
        <div className="rounded-[7px] border border-border bg-secondary p-[12px] font-mono text-[10px] leading-[20px] [overflow-wrap:anywhere]">
          <b className="flex items-center gap-[6px] font-normal">
            <FileText size={13} />
            {filename}
          </b>
          <pre className="mt-[7px] whitespace-pre-wrap">{`{\n  workflow: ${selected.name}\n  agents: [${exportMode === "bundle" ? bound.map((agent) => agent.name).join(", ") : ""}]\n  manifest: { mode: "${exportMode}" }\n}`}</pre>
          <p className="mt-[8px] text-muted-foreground">{t("pages.workflows.export.jsonNote")}</p>
        </div>
        <div className="rounded-[7px] border border-border bg-secondary p-[12px] text-[10px] leading-[17px]">
          <b className="font-medium">{t("pages.workflows.export.importRule")}</b>
          <p className="mt-[5px] text-subtle-foreground">
            {t("pages.workflows.export.importNote")}
          </p>
        </div>
        <Button
          variant="primary"
          className="mt-auto"
          disabled={exportMode === "bundle" && missing.length > 0}
          onClick={() => {
            try {
              saveFile(filename, exportBundle(selected, store.agents, exportMode));
            } catch (error) {
              setError((error as Error).message);
            }
          }}
        >
          <Download size={14} />
          {t("app.shell.downloadFlow")}
        </Button>
      </div>
    </div>
  );
}
