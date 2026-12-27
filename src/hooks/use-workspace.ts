import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { useRunEvents, useServiceState } from "@/hooks/use-service-state";
import { api } from "@/lib/api";
import type { RunRow } from "@/lib/run-types";
import {
  type Agent,
  AgentSchema,
  BundleSchema,
  bugfix,
  type Flow,
  FlowSchema,
  type FlowStep,
  type Store,
} from "@/lib/workflow-model";
import { usePreferencesStore } from "@/stores/preferences";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
import type { RunDetail, RunSeed, RunsResponse } from "@/types";

const keys = {
  runs: ["studio", "runs"] as const,
  run: (id: string) => ["studio", "run", id] as const,
};
export function useWorkspaceController() {
  const { t, i18n } = useTranslation();
  const {
    store,
    setStore,
    ready,
    persistenceError,
    legacyAvailable,
    importLocal,
    connectionError,
  } = useServiceState();
  const navigate = useNavigate(),
    route = useLocation().pathname.slice(1) || "workflows";
  const chosenFlow = useWorkspaceUiStore((s) => s.chosenFlow);
  const { setNotice, setError, setDialog, setChosenFlow, setAgentDraft, resetNavigation } =
    useWorkspaceUiStore(
      useShallow((s) => ({
        setNotice: s.setNotice,
        setError: s.setError,
        setDialog: s.setDialog,
        setChosenFlow: s.setChosenFlow,
        setChosenProject: s.setChosenProject,
        setAgentDraft: s.setAgentDraft,
        resetNavigation: s.resetNavigation,
      })),
    );
  useEffect(() => {
    resetNavigation();
  }, [route, resetNavigation]);
  const [deleteText, setDeleteText] = useState(""),
    [reassign, setReassign] = useState(""),
    [exportMode, setExportMode] = useState<"bundle" | "references" | "workflow">("bundle"),
    [bundle, setBundle] = useState<ReturnType<typeof BundleSchema.parse> | null>(null),
    [importMap, setImportMap] = useState<Record<string, string>>({});
  useEffect(() => {
    if (ready)
      useWorkspaceUiStore.getState().reconcileSelections(
        store.flows.filter((f) => !f.archived).map((f) => f.id),
        store.projects.map((p) => p.id),
      );
  }, [ready, store.flows, store.projects]);
  const client = useQueryClient(),
    fileRef = useRef<HTMLInputElement>(null);
  const [section, id, mode] = route.split("/");
  const [flowDraft, setFlowDraft] = useState<Flow | null>(() => {
    try {
      const value = sessionStorage.getItem(`flowtory.new-flow.${id}`);
      return value ? FlowSchema.parse(JSON.parse(value)) : null;
    } catch {
      return null;
    }
  });
  const selected =
    (flowDraft?.id === id ? flowDraft : null) ||
    store.flows.find((f) => f.id === (section === "workflows" ? id : chosenFlow)) ||
    store.flows.find((f) => !f.archived) ||
    bugfix;
  const selectedAgent = store.agents.find((a) => a.id === id) || store.agents[0];
  const projects = store.projects;
  const runsQuery = useQuery({
    queryKey: keys.runs,
    queryFn: ({ signal }) => api<RunsResponse>("/api/runs", undefined, signal),
    refetchInterval: 3000,
    retry: 1,
  });
  const detailQuery = useQuery({
    queryKey: keys.run(id || ""),
    queryFn: ({ signal }) => api<RunDetail>("/api/runs/" + id, undefined, signal),
    enabled: section === "runs" && !!id && id.startsWith("run-"),
    refetchInterval: 2500,
    retry: 1,
  });
  useEffect(() => {
    if (ready)
      usePreferencesStore
        .getState()
        .initializePreferences({ theme: store.theme, collapsed: store.collapsed });
  }, [ready, store.theme, store.collapsed]);
  useRunEvents(id || "", section === "runs" && !!id && id.startsWith("run-"));
  const detail = detailQuery.data;
  const runtime = runsQuery.isSuccess && !runsQuery.isError;
  const rows: RunRow[] = (runsQuery.data?.runs || []).map((r) => ({
    id: r.id,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    executed: r.executed,
    runKind: r.runKind,
    humanMinutes: r.humanMinutes,
    annotations: r.annotations,
    provenance: r.provenance,
    task: r.task,
    project: r.projectId || r.workspaceId || "unassigned",
    verdict: r.endedAt ? r.outcome || r.status : runsQuery.data?.statuses[r.id] || "running",
    state: runsQuery.data?.statuses[r.id] || "starting",
    progress: r.endedAt ? t("common.status.finished") : t("app.messages.inProgress"),
    time: r.startedAt
      ? Math.round(
          ((r.endedAt ? Date.parse(r.endedAt) : Date.now()) - Date.parse(r.startedAt)) / 60000,
        ) + "m"
      : "—",
  }));
  const run =
    rows.find((r) => r.id === id) ||
    (detail
      ? {
          id: detail.record.id,
          runKind: detail.record.runKind,
          task: detail.record.task,
          project: detail.record.projectId || detail.record.workspaceId || "",
          verdict: detail.record.endedAt ? detail.record.outcome : detail.status,
          state: detail.status,
          progress: "",
          time: "—",
        }
      : null);
  const historyProjects = [
    ...projects,
    ...[...new Set(rows.map((r) => r.project))]
      .filter((p) => !projects.some((x) => x.id === p))
      .map((p) => ({
        id: p,
        name: t("app.messages.archivedProject"),
        source: { kind: "local" as const, localPath: "" },
      })),
  ];
  const approve = useMutation({
    mutationFn: () => {
      const approval = detail?.approvals.find((a) => a.status === "pending");
      if (!approval || !detail)
        throw Error(t("app.messages.refreshTheCurrentApprovalBeforeDeciding"));
      return api("/api/v1/runs/" + id + "/decision", {
        approvalId: approval.id,
        operationDigest: approval.operationDigest,
        expectedRevision: detail.revision,
        decision: "approve",
        actor: store.profile.name,
        idempotencyKey: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.run(id) });
      await client.invalidateQueries({ queryKey: keys.runs });
    },
    onError: (e) => setError(e.message),
  });
  function nav(next: string, state?: { rerun: RunSeed }) {
    navigate("/" + next, { state });
    resetNavigation();
    window.scrollTo(0, 0);
  }
  function update(p: Partial<Store>) {
    return setStore((s) => ({ ...s, ...p }));
  }
  function open(kind: string) {
    setError("");
    setDialog(kind);
    setDeleteText("");
    setReassign("");
  }
  function start(project?: string, flowId?: string, source?: RunDetail | null) {
    setChosenFlow(flowId || selected.id);
    if (project) useWorkspaceUiStore.getState().setChosenProject(project);
    nav(
      source?.record.runKind === "ad-hoc" ? "runs/quick" : "new",
      source
        ? {
            rerun: {
              sourceRunId: source.record.id,
              executorId: source.workflow.studioSnapshot?.workflow.steps[0]?.agentId,
              workflowId:
                source.workflow.studioSnapshot?.workflow.react &&
                source.workflow.studioSnapshot.workflow.id.startsWith("main-agent-")
                  ? "main-agent"
                  : flowId || selected.id,
              projectId: project || "",
              task:
                ["fail", "review"].includes(source.record.outcome || "") ||
                ["failed", "interrupted"].includes(source.executionStatus)
                  ? `${source.record.task}\n\nRepair source run ${source.record.id}. Diagnose and fix the recorded failures, then rerun acceptance checks and independent verification. The new checkout starts from the confirmed source commit; inspect and recreate any required prior changes.\n\nReview: ${JSON.stringify(source.verification?.review)}\nChecks: ${JSON.stringify(source.checks)}\nExecution errors: ${JSON.stringify(source.events.filter((event) => /failed|interrupted/.test(event.type)).slice(-5))}`
                  : source.record.task,
              criteria: source.criteria,
              checks: source.plannedChecks,
            },
          }
        : undefined,
    );
  }
  async function saveFlow(flow: Flow) {
    const parsed = FlowSchema.parse({ ...flow, updatedAt: new Date().toISOString() });
    const saved = await update({
      flows: store.flows.some((f) => f.id === flow.id)
        ? store.flows.map((f) => (f.id === flow.id ? parsed : f))
        : [...store.flows, parsed],
    });
    if (!saved) return false;
    sessionStorage.removeItem(`flowtory.new-flow.${flow.id}`);
    setFlowDraft(null);
    nav("workflows/" + flow.id);
    setNotice(
      t("app.messages.savedValueV1ValueExistingRunsKeepTheir", {
        value0: flow.name,
        value1: flow.version,
      }),
    );
    return true;
  }
  async function saveAgent(agent: Agent) {
    const parsed = AgentSchema.parse(agent);
    const saved = await update({
      flows: store.flows.map((f) =>
        f.steps.some((s) => s.agentId === agent.id) ? { ...f, version: f.version + 1 } : f,
      ),
      agents: store.agents.some((a) => a.id === agent.id)
        ? store.agents.map((a) => (a.id === agent.id ? parsed : a))
        : [...store.agents, parsed],
    });
    if (!saved) return false;
    setAgentDraft(null);
    nav("agents/" + agent.id);
    setNotice(t("app.messages.agentVersionSavedExistingRunsKeepTheirContracts"));
    return true;
  }
  function newAgent() {
    setAgentDraft({
      id: crypto.randomUUID(),
      name: "",
      purpose: "",
      version: 0,
      tools: [],
      allowlist: [],
      context: "isolated",
      timeout: 10,
      writes: "none",
      skills: [],
      archived: false,
      runtime: "codex",
      model: "",
      mcpBindings: [],
    });
    nav("agent-new");
  }
  function newFlow() {
    open("new-flow");
  }
  // A new definition stays tab-local until the editor explicitly saves v1.
  function createFlow(name: string, templateId?: string) {
    const template = store.flows.find((flow) => flow.id === templateId);
    const base = structuredClone(template || bugfix);
    const draft: Flow = {
      ...base,
      id: crypto.randomUUID(),
      name: name.trim(),
      source: "local",
      updatedAt: undefined,
      archived: false,
      version: 1,
      description: template ? base.description : "",
      provenance: template
        ? {
            sourceWorkflowId: template.id,
            sourceRevision: template.version,
            copyId: crypto.randomUUID(),
            copiedAt: new Date().toISOString(),
          }
        : undefined,
      steps: template
        ? base.steps
        : base.steps.slice(0, 4).map((step, index) => ({
            ...step,
            id: crypto.randomUUID(),
            name: t("pages.workflows.create.emptyStep", { number: index + 1 }),
            description: "",
            inputs: [],
            produces: "",
            gate: false,
            parallel: false,
            conditionMapped: false,
            config: {},
          })),
    };
    // Normalize key order before freezing the draft baseline, including after reload.
    const normalized = FlowSchema.parse(draft);
    sessionStorage.setItem(`flowtory.new-flow.${draft.id}`, JSON.stringify(normalized));
    setFlowDraft(normalized);
    setDialog("");
    nav("workflows/" + draft.id + "/edit");
  }
  function discardFlowDraft() {
    if (flowDraft) sessionStorage.removeItem(`flowtory.new-flow.${flowDraft.id}`);
    setFlowDraft(null);
    nav("workflows");
  }
  async function importFile(file: File) {
    try {
      if (file.size > 2e6) throw Error(t("app.messages.bundleMustBeSmallerThan2Mb"));
      setBundle(BundleSchema.parse(JSON.parse(await file.text())));
      setImportMap({});
      open("import");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function finishImport() {
    if (!bundle) return;
    const mapping: Record<string, string> = {};
    const imported: Agent[] = [];
    for (const agent of bundle.agents) {
      const newId = crypto.randomUUID();
      mapping[agent.id] = newId;
      imported.push({
        ...agent,
        id: newId,
        name: agent.name + t("app.messages.importSuffix"),
      });
    }
    for (const step of bundle.workflow.steps) {
      if (!step.agentId && ["approval", "summary", "testgen", "command"].includes(step.operation))
        continue;
      if (!mapping[step.agentId])
        mapping[step.agentId] =
          importMap[step.agentId] ||
          (store.agents.some((a) => a.id === step.agentId && !a.archived) ? step.agentId : "");
      if (!mapping[step.agentId]) {
        setError(t("app.messages.mapEveryMissingAgentBeforeImporting"));
        return;
      }
    }
    const flow = {
      ...bundle.workflow,
      provenance: {
        sourceWorkflowId: bundle.workflow.id,
        sourceRevision: bundle.workflow.version,
        copyId: crypto.randomUUID(),
        copiedAt: new Date().toISOString(),
      },
      id: crypto.randomUUID(),
      name: bundle.workflow.name + t("app.messages.importSuffix"),
      source: "imported",
      executionTemplate: bundle.workflow.executionTemplate?.map((step) => ({
        ...step,
        agentId: step.agentId ? mapping[step.agentId] : undefined,
        config:
          step.type === "control.parallel"
            ? {
                ...step.config,
                branches: (step.config.branches as { agentId: string }[]).map((branch) => ({
                  ...branch,
                  agentId: mapping[branch.agentId] || branch.agentId,
                })),
              }
            : step.config,
      })),
      steps: bundle.workflow.steps.map((s) => ({
        ...s,
        agentId: s.agentId ? mapping[s.agentId] : "",
      })),
    };
    const saved = await update({
      flows: [...store.flows, flow],
      agents: [...store.agents, ...imported],
    });
    if (!saved) return;
    setDialog("");
    nav("workflows/" + flow.id);
    setNotice(t("app.messages.importedAnIndependentWorkflowAndItsAgentContracts"));
  }
  const routeTitles: Record<string, string> = {
    workflows: t("app.shell.workflows"),
    runs: t("app.shell.runs"),
    projects: t("app.shell.projects"),
    agents: t("app.shell.agents"),
    new: t("app.shell.runs"),
    home: t("app.shell.home"),
    "agent-new": t("app.shell.agents"),
    profile: t("app.shell.profile"),
  };
  const stepFlow =
    detail?.workflow?.studioSnapshot?.workflow ||
    (detail?.workflow
      ? {
          ...selected,
          name: detail.workflow.name,
          steps: detail.workflow.steps
            .filter((s) => !s.id.startsWith("gate-"))
            .map((s, i) => ({
              ...selected.steps[i % selected.steps.length],
              id: s.id,
              name: s.title,
              agentId: s.role,
              description: s.description,
              produces: s.output,
              operation: ([
                "analysis",
                "planning",
                "implementation",
                "testgen",
                "verification",
              ].includes(s.id)
                ? s.id
                : "summary") as FlowStep["operation"],
              parallel: false,
            })),
        }
      : selected);
  const editor = section === "workflows" && mode === "edit";
  const agentEditor = section === "agent-new" || (section === "agents" && mode === "edit");
  return {
    i18n,
    store,
    setStore,
    ready,
    persistenceError,
    legacyAvailable,
    importLocal,
    connectionError,
    route,
    deleteText,
    setDeleteText,
    reassign,
    setReassign,
    exportMode,
    setExportMode,
    bundle,
    setBundle,
    importMap,
    setImportMap,
    client,
    fileRef,
    section,
    id,
    mode,
    selected,
    selectedAgent,
    projects,
    runsQuery,
    detailQuery,
    detail,
    runtime,
    rows,
    run,
    historyProjects,
    approve,
    nav,
    update,
    open,
    start,
    saveFlow,
    saveAgent,
    newAgent,
    newFlow,
    createFlow,
    flowDraft,
    discardFlowDraft,
    importFile,
    finishImport,
    routeTitles,
    stepFlow,
    editor,
    agentEditor,
  };
}
export type WorkspaceContext = ReturnType<typeof useWorkspaceController>;
