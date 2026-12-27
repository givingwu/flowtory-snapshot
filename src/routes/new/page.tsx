import { useMutation } from "@tanstack/react-query";
import {
  Bot,
  Check,
  ChevronDown,
  CircleHelp,
  Eye,
  FolderPlus,
  GitBranch,
  LockKeyhole,
  Play,
  RefreshCw,
  Route,
} from "lucide-react";
import { type SetStateAction, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  AcceptanceEditor,
  type CheckDraft,
  type ConditionDraft,
} from "@/components/workspace/acceptance-editor";
import { DraftNotice } from "@/components/workspace/draft-guard";
import {
  DefinitionList,
  FormSection,
  PageHeading,
  SideColumn,
  WorkspaceColumns,
} from "@/components/workspace/page";
import { RunRequestError } from "@/components/workspace/run-request-error";
import { TaskEditor } from "@/components/workspace/task-editor";
import { Panel } from "@/components/workspace/ui";
import { VerificationPlan } from "@/components/workspace/verification-plan";
import { useSessionDraft } from "@/hooks/use-session-draft";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { api } from "@/lib/api";
import { executionProject } from "@/lib/project-execution";
import { quickRunFlow } from "@/lib/quick-run";
import { summarizeVerification } from "@/lib/verification-plan";
import { compile, type Store } from "@/lib/workflow-model";
import { Criterion } from "@/shared/contracts.mts";
import { RunEditorDraft } from "@/shared/editor-drafts.mts";
import { ProjectScripts } from "@/shared/project-scripts.mts";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
import type { RunSeed } from "@/types";

function StartRun({
  quick = false,
  store,
  selectedFlow,
  selectedProject,
  runtime,
  seed,
  onProject,
  onCreated,
  onSignIn,
}: {
  quick?: boolean;
  store: Store;
  selectedFlow: string;
  selectedProject: string;
  runtime: boolean;
  seed?: RunSeed;
  onProject: () => void;
  onCreated: (id: string) => void;
  onSignIn: () => void;
}) {
  const { t } = useTranslation();

  const navigate = useNavigate();
  const [quickId] = useState(() => "quick-" + crypto.randomUUID());
  const [mainId] = useState(() => "main-agent-" + crypto.randomUUID());
  const initialFlow = store.flows.find((f) => f.id === (seed?.workflowId || selectedFlow));
  const session = useSessionDraft(
    `run:${quick ? "quick:" : ""}${seed?.sourceRunId || "new"}`,
    {
      flowId: seed?.workflowId || selectedFlow,
      executorId: seed?.executorId || "verifier",
      projectId:
        seed?.projectId || selectedProject || store.projects.find((p) => !p.archived)?.id || "",
      task: seed?.task || "",
      conditions:
        (seed?.criteria || (!quick ? initialFlow?.acceptanceTemplate : undefined))?.map(
          (criterion) => ({ ...Criterion.parse(criterion), selected: true }),
        ) || [],
      checks: seed?.checks || (!quick ? initialFlow?.checkTemplate : undefined) || [],
    },
    RunEditorDraft,
    {
      // Sidebar defaults are transient; restoring a run must retain its chosen workflow/project.
      baseline: JSON.stringify({ seed: seed || null }),
      meaningful: (value) =>
        !!value.task.trim() ||
        value.conditions.some((item) => item.selected) ||
        value.checks.length > 0,
    },
  );
  const { flowId, executorId, projectId, task, conditions, checks } = session.draft;
  const executor = store.agents.find((a) => a.id === executorId && !a.archived);
  function patch<K extends keyof typeof session.draft>(
    key: K,
    value: SetStateAction<(typeof session.draft)[K]>,
  ) {
    session.setDraft((current) => ({
      ...current,
      [key]:
        typeof value === "function"
          ? (value as (previous: (typeof current)[K]) => (typeof current)[K])(current[key])
          : value,
    }));
  }
  const setFlowId = (value: string) => patch("flowId", value);
  const setExecutorId = (value: string) => patch("executorId", value);
  const setProjectId = (value: string) => patch("projectId", value);
  const setTask = (value: string) => patch("task", value);
  const setConditions = (value: SetStateAction<ConditionDraft[]>) => patch("conditions", value);
  const setChecks = (value: SetStateAction<CheckDraft[]>) => patch("checks", value);
  const [consent, setConsent] = useState(false);
  const [scripts, setScripts] = useState<ProjectScripts["scripts"]>([]);
  const project = store.projects.find((p) => p.id === projectId && !p.archived),
    flow: import("@/lib/workflow-model").Flow | undefined = quick
      ? executor && quickRunFlow(executor, quickId)
      : flowId === "main-agent"
        ? {
            id: mainId,
            name: t("pages.workflows.editor.react"),
            source: "main-agent",
            version: 1,
            react: true,
            steps: [],
            archived: false,
            description: "",
          }
        : store.flows.find((f) => f.id === flowId) || store.flows[0];
  // Derive from the same compiled contract submitted for preview, including parallel branches.
  const runtimeAgents = (() => {
    try {
      return flow ? compile(flow, store.agents, store.skills).agents : [];
    } catch {
      return [];
    }
  })();
  const runtimeNames = [
    ...new Set(
      runtimeAgents.map((agent) => (agent.runtime === "claude" ? "Claude Code CLI" : "Codex CLI")),
    ),
  ];
  const [scriptsLoading, setScriptsLoading] = useState(false);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const [scriptsError, setScriptsError] = useState("");
  const seedProjectActive = useRef(Boolean(seed) || session.restored);
  const initialProject = useRef(projectId);
  useEffect(() => {
    if (seedProjectActive.current && projectId === initialProject.current) return;
    seedProjectActive.current = false;
    setConditions((items) => items.filter((c) => c.scope !== "project"));
    setChecks([]);
    setScripts([]);
    setScriptsError("");
    if (!project || !runtime) {
      setScriptsLoading(false);
      return;
    }
    const controller = new AbortController();
    setScriptsLoading(true);
    api<unknown>(
      "/api/v1/projects/scripts",
      { project: executionProject(project) },
      controller.signal,
    )
      .then((value) => {
        if (controller.signal.aborted) return;
        const result = ProjectScripts.parse(value);
        setScripts(result.scripts);
        setConditions((items) => [
          ...items.filter((c) => c.scope !== "project"),
          ...result.scripts.map((script) => ({
            ...Criterion.parse({
              id: crypto.randomUUID(),
              description: script.name,
              command: script.command,
              scope: "project",
              origin: "project",
            }),
            selected: false,
          })),
        ]);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setScriptsError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setScriptsLoading(false);
      });
    return () => controller.abort();
  }, [project, projectId, runtime, seed]);
  const [preview, setPreview] = useState<{
    baseCommit: string;
    dirty: boolean;
    preflightToken: string;
  } | null>(null);
  const draft = () => {
    if (!project || !flow) throw Error(t("pages.runs.create.chooseAProjectAndWorkflow"));
    return {
      project: executionProject(project),
      task,
      sourceRunId: seed?.sourceRunId,
      workflow: {
        ...compile(flow, store.agents, store.skills),
        runKind: quick ? ("ad-hoc" as const) : ("workflow" as const),
      },
      criteria: conditions
        .filter((c) => c.selected)
        .map(({ selected: _selected, ...criterion }) => criterion),
      checks: checks
        .map((check) => ({
          ...check,
          criterionIds: check.criterionIds.filter((id) =>
            conditions.some((c) => c.id === id && c.selected),
          ),
        }))
        .filter((check) => check.criterionIds.length),
      userId: store.profile.name,
      humanMinutes: null,
    };
  };
  const plan = summarizeVerification(conditions, checks);
  const hadPreview = useRef(false);
  const [previewStale, setPreviewStale] = useState(false);
  const creationKey = useRef(crypto.randomUUID());
  const previewMutation = useMutation({
    onMutate: () => {
      setPreview(null);
      setConsent(false);
    },
    mutationFn: () =>
      api<{
        baseCommit: string;
        dirty: boolean;
        preflightToken: string;
      }>("/api/v1/runs/preview", draft()),
    onSuccess: (value) => {
      creationKey.current = crypto.randomUUID();
      setPreview(value);
      hadPreview.current = true;
      setPreviewStale(false);
    },
  });
  useEffect(() => {
    setPreview(null);
    setConsent(false);
    if (hadPreview.current) setPreviewStale(true);
  }, [
    flowId,
    executorId,
    projectId,
    task,
    conditions,
    checks,
    store.skills,
    store.agents,
    store.flows,
    store.mcpServers,
    store.environments,
  ]);
  const mutation = useMutation({
    mutationFn: () => {
      if (!preview || !consent)
        throw Error(t("pages.runs.create.previewAndConfirmThisExactRunFirst"));
      return api<{
        id: string;
      }>("/api/v1/runs", {
        ...draft(),
        preflightToken: preview.preflightToken,
        confirmed: true,
        idempotencyKey: creationKey.current,
      });
    },
    onSuccess: (r) => {
      session.clear();
      onCreated(r.id);
    },
  });
  return (
    <WorkspaceColumns
      variant="form"
      data-testid="run-start"
      className="min-[1201px]:grid-cols-[minmax(0,1fr)_312px] max-[760px]:gap-[16px]"
    >
      <div>
        <DraftNotice
          restored={session.restored}
          unavailable={session.unavailable}
          onDiscard={session.discard}
        />
        <PageHeading className="mb-[22px] gap-[8px] [&_h1]:text-[26px] [&_h1]:leading-[31px] max-[760px]:[&_h1]:text-[20px] max-[760px]:[&_h1]:leading-[24px] max-[760px]:mb-[16px] max-[760px]:[&_>_p]:text-[12px] max-[760px]:[&_>_p]:leading-[18px] [&_>_p]:max-w-[600px] [&_>_p]:text-[13.5px] [&_>_p]:leading-[20px]">
          <h1>{t(quick ? "pages.runs.methods.quick" : "pages.runs.create.startARun")}</h1>
          <p>
            {t(
              quick
                ? "pages.runs.methods.quickDescription"
                : "pages.runs.create.oneTaskOneRepositoryAndAcceptanceConditionsYouCan",
            )}
          </p>
          {!quick && (
            <Button variant="ghost" onClick={() => navigate("/runs/quick")}>
              {t("pages.runs.methods.quick")}
            </Button>
          )}
        </PageHeading>
        <FormSection
          title={t(quick ? "pages.runs.methods.executor" : "pages.runs.create.workflow")}
        >
          <div className="flex min-h-[69px] items-center gap-[14px] rounded-[10px] border border-border bg-card p-[14px_16px]">
            <span className="grid size-[34px] shrink-0 place-items-center rounded-[8px] border border-border bg-accent-tint-soft text-accent-label">
              {quick ? <Bot size={17} /> : <Route size={17} />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-medium">
                  {quick ? executor?.name : flow?.name}
                </span>
                <span className="rounded-[4px] bg-muted px-[7px] py-[3px] font-mono text-[9.5px] text-muted-foreground">
                  {quick ? `v${executor?.version}` : `v1.${flow?.version}`}
                </span>
              </div>
              <p className="mt-[4px] text-[11.5px] leading-[17px] text-muted-foreground">
                {quick ? (
                  `${executor?.purpose || ""} ${executor?.allowlist.join(" · ") || ""}`
                ) : flow?.react ? (
                  t("pages.workflows.editor.reactHint")
                ) : (
                  <>
                    {flow?.steps.length || 0} {t("pages.runs.create.steps")} ·{" "}
                    {flow?.steps.filter((s) => s.gate).length || 0}{" "}
                    {t("pages.runs.create.humanGates")}
                  </>
                )}
              </p>
            </div>
            <div className="relative h-[32px] w-[71px] shrink-0 [&_[data-slot=native-select-wrapper]]:absolute [&_[data-slot=native-select-wrapper]]:inset-0 [&_select]:m-0 [&_select]:h-full [&_select]:cursor-pointer [&_select]:opacity-0 [&_svg]:hidden focus-within:ring-2 focus-within:ring-ring rounded-[7px]">
              <span
                aria-hidden="true"
                className="grid h-full place-items-center rounded-[7px] border border-border bg-secondary px-[12px] text-[12.5px] text-muted-foreground"
              >
                {t("pages.runs.planUi.change")}
              </span>
              <NativeSelect
                aria-label={t(quick ? "pages.runs.methods.executor" : "pages.runs.create.workflow")}
                value={quick ? executorId : flowId}
                onChange={(e) =>
                  quick ? setExecutorId(e.target.value) : setFlowId(e.target.value)
                }
              >
                {!quick && <option value="main-agent">{t("pages.workflows.editor.react")}</option>}
                {quick
                  ? store.agents
                      .filter((a) => !a.archived && a.tools.includes("exec"))
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · v{a.version}
                        </option>
                      ))
                  : store.flows
                      .filter((f) => !f.archived && f.lifecycle !== "draft")
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} · v1.{f.version}
                        </option>
                      ))}
              </NativeSelect>
            </div>
          </div>
        </FormSection>
        <FormSection title={t("pages.runs.create.task")}>
          <div className="min-w-0">
            <label
              className="group/workspace-sr-only absolute w-[1px] h-[1px] p-[0] m-[-1px] overflow-hidden [clip:rect(0,_0,_0,_0)] whitespace-nowrap [border:0]"
              htmlFor="run-task"
            >
              {t("pages.runs.create.taskDescription")}
            </label>
            <TaskEditor
              id="run-task"
              variant="run"
              placeholder={t(
                "pages.runs.create.describeTheBugExpectedBehaviorAndAReproducibleExample",
              )}
              value={task}
              onChange={setTask}
            />
          </div>
        </FormSection>
        <AcceptanceEditor
          task={task}
          conditions={conditions}
          checks={checks}
          scripts={scripts}
          loading={scriptsLoading}
          error={scriptsError}
          onConditions={setConditions}
          onChecks={setChecks}
        />
      </div>
      <SideColumn className="flex flex-col min-[1001px]:sticky min-[1001px]:top-[80px] min-[1001px]:h-[calc(100dvh-96px)] min-[1001px]:self-start max-[1000px]:flex max-[760px]:gap-[16px]">
        <div className="min-h-0 min-[1001px]:flex-1 min-[1001px]:overflow-y-auto space-y-[14px]">
          <VerificationPlan plan={plan} />
          <div className="min-w-0">
            <Button
              variant="workspaceText"
              className="hidden w-full justify-between rounded-[10px] border border-border bg-card p-[12px_14px] text-[11.5px] max-[760px]:flex"
              aria-expanded={mobileContextOpen}
              aria-controls="run-context-fields"
              onClick={() => setMobileContextOpen(!mobileContextOpen)}
            >
              {t("pages.runs.planUi.contextSettings")}
              <ChevronDown size={12} />
            </Button>
            <div
              id="run-context-fields"
              className={
                "space-y-[14px] " +
                (mobileContextOpen ? "max-[760px]:mt-[10px]" : "max-[760px]:hidden")
              }
            >
              <Panel
                title={t("pages.runs.planUi.runContext")}
                meta={t("pages.runs.create.frozenOnStart")}
              >
                <DefinitionList className="mb-[15px] mt-[7px] gap-y-[11px]">
                  <dt className="self-center">{t("pages.runs.create.project")}</dt>
                  <dd className="flex min-w-0 items-center gap-1">
                    <NativeSelect
                      aria-label={t("pages.runs.create.project")}
                      className="m-0 min-h-[26px] text-[10.5px]"
                      value={projectId}
                      onChange={(e) => {
                        setProjectId(e.target.value);
                        setConsent(false);
                      }}
                    >
                      <option value="">{t("pages.runs.create.chooseARealProject")}</option>
                      {store.projects
                        .filter((p) => !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </NativeSelect>
                    <Button
                      variant="workspaceIcon"
                      className="size-[24px] min-h-0 shrink-0 p-0"
                      aria-label={t("pages.runs.create.newProject")}
                      onClick={onProject}
                    >
                      <FolderPlus size={12} />
                    </Button>
                  </dd>
                  <dt>{t("pages.runs.planUi.repository")}</dt>
                  <dd
                    title={
                      project?.source.kind === "local"
                        ? project.source.localPath
                        : project?.source.remoteUrl
                    }
                    className="truncate"
                  >
                    {project?.source.kind === "local"
                      ? project.source.localPath
                      : project?.source.remoteUrl}
                  </dd>
                  <dt>{t("pages.runs.create.base")}</dt>
                  <dd>{preview?.baseCommit?.slice(0, 12) || t("common.labels.pending")}</dd>
                  <dt>{t("pages.runs.create.worktree")}</dt>
                  <dd>{t("pages.runs.create.isolatedFromConfirmedCommit")}</dd>
                  <dt>{t("pages.runs.create.runtime")}</dt>
                  <dd>
                    {runtimeNames.length
                      ? t("pages.runs.create.derivedRuntime", {
                          runtimes: runtimeNames.join(" + "),
                          count: runtimeAgents.length,
                        })
                      : t("pages.runs.create.noDerivedRuntime")}
                  </dd>
                </DefinitionList>
                {preview?.dirty && (
                  <p className="px-[15px] pb-[14px] text-[10.5px] text-muted-foreground">
                    {t("pages.runs.create.sourceHasUncommittedChangesTheyAreExcludedFrom")}
                  </p>
                )}
              </Panel>
              <Panel title={t("pages.runs.planUi.humanGates")}>
                <div className="space-y-[10px] px-[15px] pb-[15px] text-[11px]">
                  {flow?.react ? (
                    <>
                      <p>{t("pages.workflows.editor.reactDescription")}</p>
                      <p>{runtimeAgents.map((a) => a.name).join(" · ")}</p>
                    </>
                  ) : (
                    flow?.steps
                      .filter((step) => step.gate)
                      .map((step) => (
                        <p key={step.id} className="flex items-start gap-2">
                          <span className="mt-[5px] size-[5px] shrink-0 rounded-full bg-warning-foreground" />
                          <span>{step.name}</span>
                        </p>
                      ))
                  )}
                  {!flow?.react && !flow?.steps.some((step) => step.gate) && (
                    <p className="text-muted-foreground">{t("pages.runs.planUi.noHumanGates")}</p>
                  )}
                  <p className="flex items-start gap-2 text-muted-foreground">
                    <CircleHelp size={11} className="mt-1 shrink-0" />
                    {t("pages.runs.planUi.inconclusive")}
                  </p>
                </div>
              </Panel>
              <Panel title={t("pages.runs.planUi.permissions")}>
                <div className="space-y-[9px] px-[15px] pb-[15px] text-[11px] text-muted-foreground">
                  <p className="flex items-center gap-2">
                    <Check size={12} className="shrink-0 text-success-foreground" />
                    {t("pages.runs.create.readTheChosenRepositoryOnly")}
                  </p>
                  <p className="flex items-center gap-2">
                    <Check size={12} className="shrink-0 text-success-foreground" />
                    {t("pages.runs.planUi.plannedPermission", { count: plan.commandCount })}
                  </p>
                  <p className="flex items-center gap-2">
                    <Check size={12} className="shrink-0 text-success-foreground" />
                    {t("pages.runs.create.writeInsideTheIsolatedWorktree")}
                  </p>
                  <p className="flex items-center gap-2">
                    <LockKeyhole size={12} className="shrink-0" />
                    {t("pages.runs.create.externalStepsRequireASeparateExplicitApproval")}
                  </p>
                </div>
              </Panel>
            </div>
          </div>
        </div>
        <div
          data-testid="run-start-actions"
          className="sticky bottom-0 z-10 mt-auto shrink-0 space-y-[8px] border-t border-border bg-background pt-[12px] pb-[4px] min-[1001px]:max-h-[calc(100dvh-112px)] min-[1001px]:overflow-y-auto"
        >
          {(previewMutation.error || mutation.error) && (
            <RunRequestError error={(mutation.error || previewMutation.error)!} />
          )}
          <Button
            variant="primary"
            className="group/workspace-full h-[40px] w-full gap-2 rounded-[8px] text-[13px]"
            disabled={
              !runtime ||
              scriptsLoading ||
              previewMutation.isPending ||
              !task.trim() ||
              !conditions.some((c) => c.selected)
            }
            onClick={() => previewMutation.mutate()}
          >
            <Eye size={13} />
            {previewMutation.isPending
              ? t("pages.runs.create.checkingCapabilities")
              : t("pages.runs.create.previewExactRun")}
          </Button>
          <p className="text-center text-[10.5px] leading-[15px] text-muted-foreground">
            {t("pages.runs.planUi.startNote")}
          </p>
          <p
            id="run-start-status"
            role="status"
            className={
              (!preview && !previewMutation.isPending ? "sr-only " : "") +
              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
            }
          >
            {previewMutation.isPending
              ? t("pages.runs.create.checkingCapabilities")
              : !preview
                ? t("pages.runs.create.previewRequiredToStart")
                : !consent
                  ? t("pages.runs.create.confirmPreviewToStart", {
                      commit: preview.baseCommit.slice(0, 12),
                    })
                  : t("pages.runs.create.readyToStart", {
                      commit: preview.baseCommit.slice(0, 12),
                    })}
          </p>
          {previewStale && (
            <p
              data-testid="preview-stale"
              className="flex items-center gap-[7px] rounded-[7px] bg-warn-tint px-[10px] py-[7px] text-[10.5px] text-warning-foreground"
            >
              <RefreshCw size={11} className="shrink-0" />
              {t("pages.runs.planUi.stale")}
            </p>
          )}
          <label className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0] group/workspace-consent m-[18px_0] text-subtle-foreground text-[10px] items-start max-[760px]:mt-[0]">
            <Input
              type="checkbox"
              checked={consent}
              disabled={!preview || previewMutation.isPending}
              aria-describedby="run-start-status"
              onChange={(e) => setConsent(e.target.checked)}
            />
            {t("pages.runs.create.iConfirmTheseCommandsAndTheirSideEffects")}
          </label>
          {store.profile.signedIn ? (
            <Button
              variant="primary"
              className="group/workspace-full h-[40px] w-full rounded-[8px] disabled:border disabled:border-border disabled:bg-secondary disabled:text-muted-foreground disabled:opacity-100"
              disabled={
                !consent || !runtime || mutation.isPending || !preview || previewMutation.isPending
              }
              aria-describedby="run-start-status"
              onClick={() => mutation.mutate()}
            >
              <Play size={14} />
              {mutation.isPending
                ? t("pages.runs.create.creatingRun")
                : t("pages.runs.create.startRun")}
            </Button>
          ) : (
            <Button variant="primary" className="group/workspace-full w-full" onClick={onSignIn}>
              {t("pages.runs.create.activateLocalProfile")}
            </Button>
          )}
          {quick && (
            <p className="mt-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <GitBranch size={13} />
              {t("pages.runs.methods.adoptLater")}
            </p>
          )}
          <p className="group/workspace-start-note [font:8px_/_1.8_var(--mono)] text-muted-foreground text-center mt-[12px]">
            {runtime
              ? t("pages.runs.create.localServiceConnectedCodexIsCheckedAtStart")
              : t("pages.runs.create.startNpmRunServerToConnectTheLocal")}
          </p>
        </div>
      </SideColumn>
    </WorkspaceColumns>
  );
}
export default function Page() {
  const location = useLocation();
  const quick = location.pathname === "/runs/quick";
  const seed = (location.state as { rerun?: RunSeed } | null)?.rerun;
  const { chosenFlow, chosenProject, setProjectDraft } = useWorkspaceUiStore(
    useShallow((s) => ({
      chosenFlow: s.chosenFlow,
      chosenProject: s.chosenProject,
      setProjectDraft: s.setProjectDraft,
    })),
  );

  const { store, runtime, open, client, nav } = useWorkspace();
  return (
    <StartRun
      key={String(quick) + chosenFlow + chosenProject}
      quick={quick}
      store={store}
      selectedFlow={chosenFlow}
      selectedProject={chosenProject}
      runtime={runtime}
      seed={seed}
      onProject={() => {
        setProjectDraft({
          id: crypto.randomUUID(),
          name: "",
          source: { kind: "local" as const, localPath: "" },
        });
        open("project");
      }}
      onCreated={(id) => {
        client.invalidateQueries({ queryKey: ["studio", "runs"] });
        nav("runs/" + id);
      }}
      onSignIn={() => open("profile")}
    />
  );
}
