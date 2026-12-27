import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Eye, Pencil, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import {
  DefinitionList,
  PageHeading,
  SideColumn,
  WorkspaceColumns,
} from "@/components/workspace/page";
import { Panel } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { api } from "@/lib/api";
import { compile } from "@/lib/workflow-model";
import { DetourHistory } from "@/shared/detours.mts";
import { DetourPolicy } from "@/shared/studio.mts";

export default function Page() {
  const { t } = useTranslation();
  const { selected: flow, saveFlow, store } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(
    flow.detourPolicy?.fromStepId || flow.steps[3]?.id || flow.steps[0].id,
  );
  const [to, setTo] = useState(
    flow.detourPolicy?.toStepId || flow.steps[4]?.id || flow.steps.at(-1)!.id,
  );
  const [cap, setCap] = useState(flow.detourPolicy?.maxDetours || 2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const policy = flow.detourPolicy;
  const history = useQuery({
    queryKey: ["studio", "detours", flow.id],
    queryFn: async () => DetourHistory.parse(await api(`/api/v1/workflows/${flow.id}/detours`)),
    refetchInterval: 3000,
  });
  const start = flow.steps.findIndex((s) => s.id === (editing ? from : policy?.fromStepId));
  const end = flow.steps.findIndex((s) => s.id === (editing ? to : policy?.toStepId));
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (start < 0 || end < start) throw Error(t("pages.workflows.detours.invalidWindow"));
      const detourPolicy = DetourPolicy.parse({
        trigger: "retryable-verification",
        fromStepId: from,
        toStepId: to,
        maxDetours: cap,
      });
      compile({ ...flow, lifecycle: "promoted", detourPolicy }, store.agents, store.skills);
      await saveFlow({
        ...flow,
        id: crypto.randomUUID(),
        version: flow.version + 1,
        lifecycle: "draft",
        detourPolicy: DetourPolicy.parse({
          trigger: "retryable-verification",
          fromStepId: from,
          toStepId: to,
          maxDetours: cap,
        }),
      });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkspaceColumns className="[&_h2]:font-normal [&_h2]:text-muted-foreground">
      <div>
        <PageHeading>
          <h1>{t("pages.workflows.detours.title")}</h1>
          <p>{t("pages.workflows.detours.description")}</p>
        </PageHeading>
        <Panel title={t("pages.workflows.detours.mainFlow")}>
          <div className="overflow-x-auto px-4 pb-4">
            <div className="flex min-w-max items-start gap-[14px]">
              {flow.steps.map((step, index) => (
                <div key={step.id} className="flex items-start gap-[14px]">
                  <div className="w-[92px] text-center">
                    <div
                      className={`relative grid h-[34px] place-items-center rounded-md border font-mono text-xs ${index >= start && index <= end ? "border-accent bg-accent-tint text-accent-label" : "border-border bg-secondary"}`}
                    >
                      {step.id}
                      {step.gate && (
                        <span className="absolute right-1 top-0 text-accent-label">◇</span>
                      )}
                    </div>
                    {index >= start && index <= end && (
                      <div className="mt-3 h-1 rounded bg-warning" />
                    )}
                  </div>
                  {index < flow.steps.length - 1 && (
                    <ChevronRight size={12} className="mt-3 text-muted-foreground" />
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 font-mono text-[10px] text-warning-foreground">
              {policy || editing
                ? `${editing ? from : policy?.fromStepId}–${editing ? to : policy?.toStepId} · ${editing ? cap : policy?.maxDetours} ${t("pages.workflows.detours.perRun")}`
                : t("pages.workflows.detours.undeclared")}
            </p>
            <p className="mt-3 text-xs text-muted-foreground">
              ◇ {t("pages.workflows.detours.legend")}
            </p>
          </div>
        </Panel>
        <Panel title={t("pages.workflows.detours.policy")}>
          <DefinitionList>
            <dt>{t("pages.workflows.detours.trigger")}</dt>
            <dd>{t("pages.workflows.detours.retryable")}</dd>
            <dt>{t("pages.workflows.detours.window")}</dt>
            <dd>
              {editing ? (
                <div className="flex gap-2">
                  {["from", "to"].map((field) => (
                    <NativeSelect
                      key={field}
                      aria-label={t(
                        field === "from"
                          ? "pages.workflows.detours.from"
                          : "pages.workflows.detours.to",
                      )}
                      value={field === "from" ? from : to}
                      onChange={(e) =>
                        field === "from" ? setFrom(e.target.value) : setTo(e.target.value)
                      }
                    >
                      {flow.steps.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} · {s.name}
                        </option>
                      ))}
                    </NativeSelect>
                  ))}
                </div>
              ) : policy ? (
                `${policy.fromStepId}–${policy.toStepId}`
              ) : (
                "—"
              )}
            </dd>
            <dt>{t("pages.workflows.detours.cap")}</dt>
            <dd>
              {editing ? (
                <NativeSelect
                  aria-label={t("pages.workflows.detours.cap")}
                  value={cap}
                  onChange={(e) => setCap(Number(e.target.value))}
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </NativeSelect>
              ) : (
                policy?.maxDetours || "—"
              )}
            </dd>
            <dt>{t("pages.workflows.detours.boundaries")}</dt>
            <dd>{t("pages.workflows.detours.inherit")}</dd>
            <dt>{t("pages.workflows.detours.gates")}</dt>
            <dd>{t("pages.workflows.detours.nextGate")}</dd>
          </DefinitionList>
        </Panel>
        <Panel title={t("pages.workflows.detours.record")}>
          {history.error && (
            <p role="alert" className="px-4 pb-3 text-xs text-destructive">
              {history.error.message}
            </p>
          )}
          {!history.data?.records.length && (
            <p className="flex items-center gap-2 px-4 pb-4 text-xs text-muted-foreground">
              <RotateCcw size={13} />
              {t("pages.workflows.detours.noRecords")}
            </p>
          )}
          {history.data?.records.map((record) => (
            <div key={`${record.runId}:${record.number}`}>
              <a
                href={`/runs/${record.runId}`}
                className="flex items-start gap-2 border-t border-border p-4 font-mono text-[11px]"
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>
                  #{record.runId} ·{" "}
                  {t("modules.runTimeline.detourRecord", {
                    number: record.number,
                    cap: record.cap,
                    step: record.reentryStepId,
                    reason: record.reason,
                  })}{" "}
                  · +{Math.round(record.durationMs / 60000)} min ·{" "}
                  {record.exhausted
                    ? t("pages.workflows.detours.capReached")
                    : record.verdict || record.status}
                </span>
              </a>
              {["completed", "failed", "cancelled", "interrupted"].includes(record.status) && (
                <a
                  className="mb-3 ml-9 inline-flex text-xs text-accent-label underline-offset-4 hover:underline"
                  href={`/runs/${record.runId}/method`}
                >
                  {t("pages.runs.methods.fromRun")}
                </a>
              )}
            </div>
          ))}
          <p className="flex gap-2 border-t border-border p-4 text-xs text-muted-foreground">
            <Eye size={13} />
            {t("pages.workflows.detours.visible")}
          </p>
        </Panel>
      </div>
      <SideColumn>
        <Panel title={t("pages.workflows.detours.may")}>
          {["how", "where", "stop"].map((key) => (
            <p key={key} className="flex gap-2 px-4 pb-3 text-xs">
              <Check size={13} className="shrink-0 text-success-foreground" />
              {t(`pages.workflows.detours.${key}`)}
            </p>
          ))}
        </Panel>
        <Panel title={t("pages.workflows.detours.never")}>
          {["skip", "cross", "leave"].map((key) => (
            <p key={key} className="flex gap-2 px-4 pb-3 text-xs">
              <X size={13} className="shrink-0 text-muted-foreground" />
              {t(`pages.workflows.detours.${key}`)}
            </p>
          ))}
        </Panel>
        {editing ? (
          <>
            <Button variant="primary" disabled={busy} onClick={() => void save()}>
              {t("pages.workflows.detours.save")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
              {t("pages.runs.methods.discard")}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => setEditing(true)}>
            <Pencil size={13} />
            {t("pages.workflows.detours.edit")}
          </Button>
        )}
        <p className="text-xs text-muted-foreground">{t("pages.workflows.detours.runtimeLimit")}</p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </SideColumn>
    </WorkspaceColumns>
  );
}
