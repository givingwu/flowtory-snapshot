import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  FilePlus,
  Keyboard,
  LifeBuoy,
  LogOut,
  Menu,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Route,
  Settings,
  Trash2,
  TriangleAlert,
  User,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useSearchParams } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { PageExperience } from "@/components/page-experience";
import { RecoveryScreen } from "@/components/recovery-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ContentViewer } from "@/components/workspace/content-viewer";
import { DraftGuardProvider } from "@/components/workspace/draft-guard";
import { WorkspaceNavItem } from "@/components/workspace/navigation";
import { ProjectListItem } from "@/components/workspace/project-list-item";
import { RemoteJobs } from "@/components/workspace/remote-jobs";
import { RemoveAgentDialog } from "@/components/workspace/remove-agent-dialog";
import { RemoveProjectDialog } from "@/components/workspace/remove-project-dialog";
import { SettingsPanel } from "@/components/workspace/settings-panel";
import { ShortcutKeyCaps, Shortcuts, shortcuts } from "@/components/workspace/shortcuts";
import { SignOutDialog } from "@/components/workspace/sign-out-dialog";
import { StepInspector } from "@/components/workspace/step-inspector";
import { Modal, Panel, Pill, saveFile } from "@/components/workspace/ui";
import { WorkflowCreate } from "@/components/workspace/workflow-create";
import { WorkflowDelete } from "@/components/workspace/workflow-delete";
import { WorkflowExport } from "@/components/workspace/workflow-export";
import { useProjectUpdates } from "@/hooks/use-project-updates";
import { useWorkspaceController, type WorkspaceContext } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { artifactName, artifactType } from "@/lib/artifacts";
import { NewProject } from "@/routes/projects/_components/create";
import { ProjectEditor } from "@/routes/projects/_components/editor";
import { RemoteProjectCreate } from "@/routes/projects/_components/remote-create";
import { botTools } from "@/shared/bot-tools.mts";
import { useAppearanceStore } from "@/stores/appearance";
import { usePreferencesStore } from "@/stores/preferences";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

const keys = {
  runs: ["studio", "runs"] as const,
  run: (id: string) => ["studio", "run", id] as const,
};
export default function WorkspaceLayout() {
  return (
    <DraftGuardProvider>
      <PageExperience />
      <WorkspaceShell context={useWorkspaceController()} />
    </DraftGuardProvider>
  );
}
function WorkspaceShell({ context }: { context: WorkspaceContext }) {
  const [removingAgent, setRemovingAgent] = useState(false);
  const { t } = useTranslation();

  const {
    store,
    ready,
    persistenceError,
    legacyAvailable,
    importLocal,
    connectionError,
    deleteText,
    setDeleteText,
    reassign,
    setReassign,
    bundle,
    importMap,
    setImportMap,
    client,
    fileRef,
    section,
    mode,
    id,
    selected,
    selectedAgent,
    projects,
    detail,
    stepFlow,
    runtime,
    rows,
    run,
    nav,
    update,
    open,
    start,
    newAgent,
    newFlow,
    importFile,
    finishImport,
    routeTitles,
    editor,
    agentEditor,
  } = context;
  const {
    drawer,
    setDrawer,
    dialog,
    setDialog,
    notice,
    setNotice,
    error,
    setError,
    mobile,
    setMobile,
    account,
    setAccount,
    setChosenProject,
    setAgentDraft,
    projectDraft,
    setProjectDraft,
  } = useWorkspaceUiStore(
    useShallow((s) => ({
      drawer: s.drawer,
      setDrawer: s.setDrawer,
      dialog: s.dialog,
      setDialog: s.setDialog,
      notice: s.notice,
      setNotice: s.setNotice,
      error: s.error,
      setError: s.setError,
      mobile: s.mobile,
      setMobile: s.setMobile,
      account: s.account,
      setAccount: s.setAccount,
      setChosenProject: s.setChosenProject,
      setAgentDraft: s.setAgentDraft,
      projectDraft: s.projectDraft,
      setProjectDraft: s.setProjectDraft,
    })),
  );
  const selectedArtifact =
    context.mode === "artifacts"
      ? detail?.artifacts.find((item) => item.id === location.pathname.split("/").at(-1))
      : null;
  const diffArtifact = !!selectedArtifact && artifactType(selectedArtifact) === "diff";
  const [searchParams] = useSearchParams();
  const chosenProject = useWorkspaceUiStore((s) => s.chosenProject);
  const activeProjectId =
    section === "runs"
      ? id
        ? run?.project
        : searchParams.get("project")
      : section === "new"
        ? chosenProject
        : null;
  const projectUpdates = useProjectUpdates(
    rows,
    ready && !connectionError && context.runsQuery.isSuccess,
    activeProjectId,
  );
  const showProjectTree = useAppearanceStore((s) => s.showProjectTree);
  const pendingShortcut = useRef<{ startedAt: number; meta: boolean } | null>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  function openAccountDialog(kind: string) {
    accountTrigger.current?.focus();
    setAccount(false);
    open(kind);
  }
  const { collapsed, setTheme, setCollapsed } = usePreferencesStore(
    useShallow((s) => ({
      collapsed: s.collapsed,
      setTheme: s.setTheme,
      setCollapsed: s.setCollapsed,
    })),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        [
          "ControlLeft",
          "ControlRight",
          "MetaLeft",
          "MetaRight",
          "ShiftLeft",
          "ShiftRight",
        ].includes(event.code)
      )
        return;
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        dialog ||
        drawer
      ) {
        pendingShortcut.current = null;
        return;
      }
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          !!target.closest("input, textarea, select, [contenteditable=true]"));
      const modified = event.ctrlKey || event.metaKey;
      if (event.code === "Escape") {
        pendingShortcut.current = null;
        return;
      }
      if (pendingShortcut.current) {
        const pending = pendingShortcut.current;
        pendingShortcut.current = null;
        if (
          !typing &&
          Date.now() - pending.startedAt < 1500 &&
          event.code === "KeyS" &&
          modified &&
          event.metaKey === pending.meta &&
          !event.shiftKey
        ) {
          event.preventDefault();
          setAccount(false);
          setDialog("shortcuts");
          return;
        }
      }
      // Workbench sidebar visibility remains available while typing, as in VS Code.
      if (typing && !(modified && event.code === "KeyB" && !event.shiftKey)) return;
      const shortcut = shortcuts.find(
        (item) =>
          item.code === event.code &&
          ("shift" in item ? item.shift : false) === event.shiftKey &&
          item.keys.includes("⌘" as never) === modified &&
          !("unavailable" in item),
      );
      if (shortcut && "nextCode" in shortcut) {
        event.preventDefault();
        pendingShortcut.current = { startedAt: Date.now(), meta: event.metaKey };
        return;
      }
      if (!shortcut) return;
      event.preventDefault();
      setAccount(false);
      if (shortcut.id === "sidebar") setCollapsed(!collapsed);
      else if (shortcut.id === "theme")
        setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
      else if (shortcut.id === "signOut") setDialog("session");
      else if (["home", "workflows", "runs", "roles"].includes(shortcut.id))
        nav(shortcut.id === "roles" ? "agents" : shortcut.id);
      else if (shortcut.id === "newRun") start();
      else {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-shortcut="${shortcut.id}"]`,
        );
        if (button && !button.disabled) {
          button.click();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, drawer, collapsed, setCollapsed, setDialog, setAccount, setTheme, nav, start]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
  if (!ready)
    return (
      <RecoveryScreen>
        <h1>{t("app.shell.connectingToYourLocalWorkspace")}</h1>
        <p>
          {connectionError ||
            t("app.shell.loadingAuthoritativeProjectAndWorkflowConfigurationFromSqlite")}
        </p>
        {connectionError && (
          <Button onClick={() => location.reload()}>{t("app.shell.retryConnection")}</Button>
        )}
      </RecoveryScreen>
    );
  return (
    <div
      className={
        "group/studio min-h-[100vh] bg-background " +
        (collapsed
          ? "group/is-collapsed [&_[class~='group/workspace-sidebar']]:w-[64px] [&_[class~='group/workspace-main']]:ml-[64px] [&_[class~='group/workspace-brand']]:p-[0] [&_[class~='group/workspace-brand']]:justify-center [&_[class~='group/workspace-brand']]:h-[54px] [&_[class~='group/workspace-brand']_b]:hidden [&_[class~='group/workspace-brand']_>_small]:hidden [&_[class~='group/workspace-project-tree']]:hidden [&_[class~='group/workspace-runtime']]:hidden [&_[class~='group/workspace-nav-label']]:hidden [&_[class~='group/workspace-user']_>_span:nth-child(2)]:hidden [&_[class~='group/workspace-user']_>_svg]:hidden [&_[class~='group/workspace-nav-item']_>_span]:hidden [&_[class~='group/workspace-nav-item']_>_small]:hidden [&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:absolute [&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:top-[55px] [&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:left-[21px] [&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:[border:0] [&_[class~='group/workspace-sidebar']_nav]:pt-[35px] [&_[class~='group/workspace-nav-item']]:p-[0] [&_[class~='group/workspace-nav-item']]:justify-center [&_[class~='group/workspace-nav-item']]:mb-[6px] [&_[class~='group/workspace-nav-item']]:h-[38px] [&_[class~='group/workspace-nav-item']_>_svg]:ml-[0] [&_[class~='group/workspace-nav-item'].active:before]:left-[0] [&_[class~='group/workspace-user']]:p-[0] [&_[class~='group/workspace-user']]:justify-center [&_[class~='group/workspace-sidebar-bottom']]:p-[15px] [&_[class~='group/workspace-account-menu']]:bottom-[40px] [&_[class~='group/workspace-account-menu']]:left-[0] max-[760px]:[&_[class~='group/workspace-main']]:ml-[0] max-[760px]:[&_[class~='group/workspace-brand']]:p-[0_16px] max-[760px]:[&_[class~='group/workspace-brand']]:justify-start max-[760px]:[&_[class~='group/workspace-brand']_b]:[display:revert] max-[760px]:[&_[class~='group/workspace-brand']_>_small]:[display:revert] max-[760px]:[&_[class~='group/workspace-brand']_>_small]:ml-[auto] max-[760px]:[&_[class~='group/workspace-project-tree']]:[display:revert] max-[760px]:[&_[class~='group/workspace-runtime']]:[display:revert] max-[760px]:[&_[class~='group/workspace-nav-label']]:[display:revert] max-[760px]:[&_[class~='group/workspace-user']_>_span:nth-child(2)]:[display:revert] max-[760px]:[&_[class~='group/workspace-user']_>_svg]:[display:revert] max-[760px]:[&_[class~='group/workspace-nav-item']_>_span]:[display:revert] max-[760px]:[&_[class~='group/workspace-nav-item']_>_small]:[display:revert] max-[760px]:[&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:static max-[760px]:[&_[class~='group/workspace-brand']_[class~='group/workspace-collapse']]:[border:1px_solid_var(--line)] max-[760px]:[&_[class~='group/workspace-sidebar']_nav]:pt-[0] max-[760px]:[&_[class~='group/workspace-nav-item']]:justify-start max-[760px]:[&_[class~='group/workspace-nav-item']]:p-[0_12px] max-[760px]:[&_[class~='group/workspace-nav-item']]:mb-[2px] max-[760px]:[&_[class~='group/workspace-nav-item']]:h-[34px] max-[760px]:[&_[class~='group/workspace-nav-item']_>_svg]:ml-[10px] max-[760px]:[&_[class~='group/workspace-nav-item'].active:before]:left-[10px] max-[760px]:[&_[class~='group/workspace-user']]:p-[12px_2px_0] max-[760px]:[&_[class~='group/workspace-user']]:justify-start max-[760px]:[&_[class~='group/workspace-sidebar-bottom']]:p-[12px_12px_14px]"
          : "") +
        (mobile
          ? " group/mobile-open max-[760px]:[&_[class~='group/workspace-sidebar']]:visible max-[760px]:[&_[class~='group/workspace-sidebar']]:[transform:translateX(0)]"
          : "")
      }
    >
      <aside className="group/workspace-sidebar w-[248px] fixed [inset:0_auto_0_0] bg-card [border-right:1px_solid_var(--line)] flex flex-col z-[30] [transition:width_0.18s] [&_nav]:p-[0_8px] max-[760px]:invisible max-[760px]:[transform:translateX(-100%)] max-[760px]:w-[248px] max-[760px]:[transition:transform_0.2s,visibility_0.2s]">
        <div
          className={
            "group/workspace-brand flex items-center gap-[7px] h-[54px] p-[6px_16px_0] shrink-0 [&_>_button:first-child]:[background:none] [&_>_button:first-child]:[border:0] [&_>_button:first-child]:p-[0] [&_>_button:first-child]:gap-[9px] [&_>_button:first-child_>_span]:grid [&_>_button:first-child_>_span]:[place-items:center] [&_>_button:first-child_>_span]:w-[24px] [&_>_button:first-child_>_span]:h-[24px] [&_>_button:first-child_>_span]:rounded-[7px] [&_b]:text-[15px] [&_b]:font-semibold [&_b]:[letter-spacing:-0.3px] [&_>_small]:font-mono [&_>_small]:text-[9px] [&_>_small]:text-muted-foreground [&_>_small]:[letter-spacing:0.6px] [&_>_small]:ml-[auto] [&_[class~='group/workspace-collapse']]:w-[22px] [&_[class~='group/workspace-collapse']]:h-[22px] [&_[class~='group/workspace-collapse']]:[border:1px_solid_var(--line)] [&_[class~='group/workspace-collapse']]:rounded-[5px] [&_[class~='group/workspace-collapse']]:p-[0]"
          }
        >
          <Button onClick={() => nav("home")} aria-label={t("app.shell.flowtoryHome")}>
            <span>
              <img
                src="/icons/favicon-light.svg"
                alt=""
                aria-hidden="true"
                className="size-[24px] dark:hidden"
              />
              <img
                src="/icons/favicon-dark.svg"
                alt=""
                aria-hidden="true"
                className="hidden size-[24px] dark:block"
              />
            </span>
            <b>{t("app.shell.flowtory")}</b>
          </Button>
          <small>{t("app.shell.alpha")}</small>
          <Button
            variant="workspaceIcon"
            className="group/workspace-collapse"
            aria-label={collapsed ? t("app.shell.expandSidebar") : t("app.shell.collapseSidebar")}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronsRight size={13} /> : <ChevronsLeft size={13} />}
          </Button>
        </div>
        <div
          className={
            "group/workspace-nav-label m-[20px_8px_8px] font-mono text-[9.5px] [letter-spacing:0.8px] text-muted-foreground leading-[13px]"
          }
        >
          {t("app.shell.work")}
        </div>
        <nav>
          <WorkspaceNavItem
            active={section === "workflows"}
            onClick={() => nav("workflows")}
            title={t("app.shell.workflows")}
            aria-label={t("app.shell.workflows")}
          >
            <Route size={16} />
            <span>{t("app.shell.workflows")}</span>
            <small>{store.flows.filter((f) => !f.archived).length}</small>
          </WorkspaceNavItem>
          <WorkspaceNavItem
            active={["runs", "new"].includes(section)}
            onClick={() => nav("runs")}
            title={t("app.shell.runs")}
            aria-label={t("app.shell.runs")}
          >
            <Activity size={16} />
            <span>{t("app.shell.runs")}</span>
            <small>
              {
                rows.filter(
                  (r) =>
                    !r.endedAt && ["starting", "running", "awaiting_approval"].includes(r.state),
                ).length
              }{" "}
              {t("app.shell.live")}
            </small>
          </WorkspaceNavItem>
          <div
            hidden={!showProjectTree}
            className="group/workspace-project-tree m-[4px_0_15px_16px] border-l border-border"
          >
            <div className="flex h-[22px] items-center justify-between pl-3">
              <span className="font-mono text-[8px] tracking-[0.8px] text-muted-foreground">
                {t("app.shell.projects")}
              </span>
              <Button
                variant="outline"
                className="h-auto min-h-0 gap-1 rounded px-1 py-0.5 font-mono text-[8px] text-muted-foreground"
                aria-label={t("app.shell.newProject")}
                onClick={() => {
                  setProjectDraft({
                    id: crypto.randomUUID(),
                    name: "",
                    source: { kind: "local" as const, localPath: "" },
                  });
                  open("project");
                }}
              >
                {t("app.shell.project")}
              </Button>
            </div>
            <RemoteJobs
              projectIds={store.projects.map((project) => project.id)}
              onReady={(job) =>
                context.setStore((current) => ({
                  ...current,
                  projects: current.projects.some((project) => project.id === job.projectId)
                    ? current.projects
                    : [
                        ...current.projects,
                        {
                          id: job.projectId,
                          name: job.name,
                          source: { kind: "local", localPath: job.localPath! },
                          runDefaults: { dirtyPolicy: "refuse" },
                        },
                      ],
                }))
              }
            />
            {projects
              .toSorted((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
              .map((p) => (
                <ProjectListItem
                  key={p.id}
                  project={p}
                  active={activeProjectId === p.id}
                  updated={projectUpdates.has(p.id)}
                  onOpen={() => {
                    setChosenProject(p.id);
                    nav("runs?project=" + encodeURIComponent(p.id));
                  }}
                  onStart={() => start(p.id)}
                  onSave={async (project) => {
                    const saved = await context.setStore((current) => ({
                      ...current,
                      projects: current.projects.map((item) =>
                        item.id === project.id ? project : item,
                      ),
                    }));
                    return !!saved;
                  }}
                  onRemove={() => {
                    setProjectDraft(structuredClone(p));
                    open("delete-project");
                  }}
                  onReveal={() => api<void>("/api/v1/projects/reveal", { projectId: p.id })}
                  onError={setError}
                />
              ))}
          </div>
          <WorkspaceNavItem
            active={section.startsWith("agent")}
            onClick={() => nav("agents")}
            title={t("app.shell.agents")}
            aria-label={t("app.shell.agents")}
          >
            <Bot size={16} />
            <span>{t("app.shell.agents")}</span>
            <small>{store.agents.filter((a) => !a.archived).length}</small>
          </WorkspaceNavItem>
        </nav>
        <div className="group/workspace-sidebar-bottom mt-[auto] p-[12px_12px_14px]">
          <Button
            className="group/workspace-runtime w-full block text-left [border:1px_solid_var(--line)] bg-secondary p-[10px] rounded-[8px] h-auto [&_>_span]:flex [&_>_span]:items-center [&_>_span]:gap-[7px] [&_b]:text-[12px] [&_b]:font-normal [&_small]:font-mono [&_small]:text-[8px] [&_small]:text-muted-foreground [&_>_small]:block [&_>_small]:mt-[7px] [&_>_small]:whitespace-normal"
            onClick={() => open("runtime")}
          >
            <span>
              <i
                className={
                  "group/workspace-dot inline-block w-[5px] h-[5px] rounded-full bg-muted-foreground shrink-0 [&.pass]:bg-success [&.review]:bg-warning [&.gate]:bg-warning [&.awaiting_approval]:bg-warning [&.fail]:bg-destructive [&.running]:bg-info " +
                  (runtime ? "pass" : "review")
                }
              />
              <b>{t("app.shell.codexRuntime")}</b>
              <small>{t("app.shell.local")}</small>
            </span>
            <small>
              {runtime
                ? t("app.shell.localServiceConnected")
                : t("app.shell.localServiceUnavailable")}
            </small>
          </Button>
          <div className="group/workspace-account-wrap relative">
            <Button
              className="group/workspace-user [background:none] [border:0] w-full text-left flex gap-[9px] p-[12px_2px_0] h-auto [&_>_span:nth-child(2)]:[flex:1] [&_>_span:nth-child(2)]:min-w-0 [&_b]:text-[12px] [&_b]:font-medium [&_b]:block [&_small]:block [&_small]:font-mono [&_small]:text-[8px] [&_small]:text-muted-foreground [&_small]:mt-[3px] [&_>_svg]:text-muted-foreground [&_>_svg]:shrink-0"
              ref={accountTrigger}
              onClick={() => setAccount(!account)}
              aria-label={t("app.shell.accountMenu")}
            >
              <span className="group/workspace-avatar w-[26px] h-[26px] bg-accent text-subtle-foreground rounded-full grid [place-items:center] text-[10px] shrink-0">
                {store.profile.name.slice(0, 2).toUpperCase()}
              </span>
              <span>
                <b>{store.profile.name}</b>
                <small>
                  {store.profile.signedIn
                    ? t("app.shell.soloWorkspace")
                    : t("app.shell.signedOutReadOnly")}
                </small>
              </span>
              <Settings size={14} />
              <ChevronDown size={12} />
            </Button>
            {account && (
              <div
                data-testid="account-design"
                className="group/workspace-account-menu absolute bottom-[45px] left-0 z-[35] w-[224px] overflow-hidden rounded-[10px] border border-input bg-card shadow-[0_14px_40px_var(--shadow)] [&_button]:h-[27px] [&_button[aria-label]]:h-[30px] [&_button]:leading-[13px] [&_button]:min-h-0 [&_button]:w-full [&_button]:justify-start [&_button]:gap-[9px] [&_button]:rounded-none [&_button]:border-0 [&_button]:border-b [&_button]:border-border [&_button:last-child]:border-b-0 [&_button]:px-[11px] [&_button]:py-0 [&_button]:text-[10.5px] [&_button]:font-normal [&_button]:shadow-none [&_svg]:size-[13px]"
              >
                <p className="px-[11px] pt-[9px] pb-[5px] font-mono text-[8.5px] leading-[11px] tracking-[0.7px] text-muted-foreground">
                  {t("app.designSettings.accountLabel")}
                </p>
                <Button className="bg-transparent" onClick={() => openAccountDialog("profile")}>
                  <User className="size-[13px]" />
                  {t("app.shell.profileAndPreferences")}
                </Button>
                <Button
                  className="bg-accent-tint-soft"
                  aria-label={t("app.settings.shortcuts")}
                  onClick={() => openAccountDialog("shortcuts")}
                >
                  <Keyboard className="size-[13px]" />
                  <span
                    className="min-w-0 flex-1 truncate text-left"
                    title={t("app.settings.shortcuts")}
                  >
                    {t("app.settings.shortcuts")}
                  </span>
                  <span className="ml-auto shrink-0">
                    <ShortcutKeyCaps id="shortcuts" />
                  </span>
                </Button>
                <Button
                  className="bg-transparent"
                  disabled
                  title={t("app.designSettings.unavailable")}
                >
                  <Users className="size-[13px]" />
                  {t("app.designSettings.switchAccount")}
                </Button>
                <Button
                  className="bg-transparent"
                  disabled
                  title={t("app.designSettings.unavailable")}
                >
                  <LifeBuoy className="size-[13px]" />
                  {t("app.designSettings.help")}
                </Button>
                <p className="px-[11px] pt-[9px] pb-[5px] font-mono text-[8.5px] leading-[11px] tracking-[0.7px] text-muted-foreground">
                  {t("app.designSettings.sessionLabel")}
                </p>
                <Button
                  className="bg-transparent text-destructive-foreground"
                  onClick={() => openAccountDialog("session")}
                >
                  <LogOut className="size-[13px]" />
                  {store.profile.signedIn ? t("app.shell.signOut") : t("app.shell.useLocalProfile")}
                </Button>
              </div>
            )}
          </div>
        </div>
      </aside>
      {mobile && (
        <Button
          className="group/workspace-mobile-overlay hidden max-[760px]:block max-[760px]:fixed max-[760px]:[inset:0] max-[760px]:h-dvh max-[760px]:min-h-dvh max-[760px]:w-screen max-[760px]:[background:var(--overlay)] max-[760px]:[border:0] max-[760px]:rounded-[0] max-[760px]:z-[25]"
          aria-label={t("app.shell.closeNavigation")}
          onClick={() => setMobile(false)}
        />
      )}
      <div className="group/workspace-main ml-[248px] min-w-0 min-h-[100vh] flex flex-col [transition:margin_0.18s] max-[760px]:ml-[0]">
        <header
          data-section={section}
          className={
            "group/workspace-topbar data-[section=new]:h-[60px] h-[56px] [border-bottom:1px_solid_var(--line)] flex items-center justify-between p-[0_28px] gap-[15px] sticky top-[0] bg-background z-[20] max-[1200px]:p-[0_22px] max-[760px]:p-[0_16px] max-[760px]:h-[56px] max-[760px]:data-[section=new]:h-[52px] max-[760px]:gap-[8px] shrink-0"
          }
        >
          <Button
            variant="workspaceIcon"
            className="group/workspace-mobile-menu hidden max-[760px]:flex"
            aria-label={t("app.shell.openNavigation")}
            onClick={() => setMobile(!mobile)}
          >
            <Menu size={section === "new" ? 16 : 18} />
          </Button>
          {section === "new" && (
            <div className="hidden min-w-0 flex-1 items-center gap-[10px] max-[760px]:flex">
              <span className="grid size-[20px] place-items-center rounded-[6px] bg-primary text-primary-foreground">
                <Route size={12} />
              </span>
              <b className="text-[14px] font-semibold">Flowtory</b>
            </div>
          )}
          <div
            className={
              (section === "new" ? "max-[760px]:hidden " : "") +
              "group/workspace-breadcrumb flex items-center gap-[12px] text-muted-foreground text-[12.5px] min-w-0 [&_button]:p-[0] [&_button]:[border:0] [&_button]:[background:none] [&_button]:text-[12.5px] [&_button]:text-muted-foreground [&_>_span]:text-[12.5px] [&_>_span]:text-foreground [&_>_span]:overflow-hidden [&_>_span]:text-ellipsis [&_>_span]:whitespace-nowrap max-[760px]:gap-[6px] max-[760px]:[flex:1] max-[760px]:[&_button]:text-[10px] max-[760px]:[&_>_span]:text-[10px] max-[760px]:[&_>_span]:max-w-[150px]"
            }
          >
            <Button
              onClick={() =>
                nav(
                  section === "runs" && mode === "method"
                    ? "workflows"
                    : section === "new"
                      ? "runs"
                      : section,
                )
              }
            >
              {section === "runs" && mode === "method"
                ? t("app.shell.workflows")
                : routeTitles[section] || t("app.shell.workflows")}
            </Button>
            {id && (
              <>
                <ChevronRight size={13} />
                <span>
                  {section === "agents"
                    ? selectedAgent?.name
                    : section === "runs"
                      ? mode === "method"
                        ? `${t("pages.runs.methods.fromRun")} #${id}`
                        : id === "quick"
                          ? t("pages.runs.methods.quick")
                          : "#" +
                            id.replace("run-", "").slice(0, 8).toUpperCase() +
                            (diffArtifact && selectedArtifact
                              ? ` / ${artifactName(selectedArtifact)}`
                              : "")
                      : selected.name}
                </span>
              </>
            )}
            {section === "workflows" && mode === "detours" && (
              <>
                <ChevronRight size={13} />
                <span>{t("pages.workflows.detours.title")}</span>
              </>
            )}
            {editor && (
              <>
                <ChevronRight size={13} />
                <span id="workspace-editor-crumb" />
              </>
            )}
            {section === "new" && (
              <>
                <ChevronRight size={13} />
                <span>{t("app.shell.newRun")}</span>
              </>
            )}
          </div>
          <div
            className={
              "group/workspace-top-actions flex items-center gap-[8px] [&_button]:text-[12.5px] [&_button]:p-[0_12px] max-[1200px]:gap-[6px] max-[1200px]:[&_button]:text-[10px] max-[1200px]:[&_button]:p-[7px_9px] max-[760px]:gap-[6px] max-[760px]:[&_button]:p-[7px] max-[760px]:[&_button]:text-[0px] max-[760px]:[&_button]:gap-[0] max-[760px]:[&_button_svg]:w-[14px] max-[760px]:[&_button_svg]:h-[14px] max-[760px]:[&_button:not(:has(svg))]:text-[10px] [&_[data-slot=native-select-wrapper]]:w-[118px] max-[760px]:[&_[data-slot=native-select-wrapper]]:w-[72px] [&_[data-slot=native-select-wrapper]]:shrink-0 [&_[data-slot=native-select]]:h-[30px] [&_[data-slot=native-select]]:min-h-[30px] [&_[data-slot=native-select]]:p-[4px_27px_4px_9px]"
            }
          >
            {section === "workflows" && !id && (
              <>
                <Button onClick={() => open("workflow-library")}>
                  <Copy size={13} />
                  {t("pages.workflows.create.library")}
                </Button>
                <Button variant="primary" onClick={newFlow}>
                  <Plus size={13} />
                  {t("app.shell.newWorkflow")}
                </Button>
              </>
            )}
            {section === "workflows" && id && !editor && mode !== "detours" && (
              <>
                <Button onClick={() => nav(`workflows/${selected.id}/edit`)}>
                  <Pencil size={13} />
                  {selected.react ? t("pages.workflows.list.edit") : t("app.shell.editSteps")}
                </Button>
                <Button onClick={() => open("export")}>
                  <Download size={13} />
                  {t("app.shell.exportFlow")}
                </Button>
                <Button
                  variant="primary"
                  disabled={section === "workflows" && selected.lifecycle === "draft"}
                  onClick={() => start()}
                >
                  <Play size={13} />
                  {t("app.shell.startRun")}
                </Button>
              </>
            )}
            {section === "workflows" && mode === "detours" && (
              <Button variant="ghost" onClick={() => nav(`workflows/${id}`)}>
                <X size={13} />
                {t("common.dialog.close")}
              </Button>
            )}
            {section === "runs" && mode === "method" && (
              <Button variant="ghost" onClick={() => nav(`runs/${id}`)}>
                <RotateCcw size={13} />
                {t("pages.runs.methods.discard")}
              </Button>
            )}
            {(editor || agentEditor) && (
              <div id="workspace-editor-actions" className="flex items-center gap-[8px]" />
            )}
            {section === "runs" && (!id || id === "quick") && (
              <Button variant="primary" onClick={() => start()}>
                <Plus size={13} />
                {t("app.shell.newRun")}
              </Button>
            )}
            {section === "runs" &&
              id &&
              id !== "quick" &&
              mode !== "method" &&
              (diffArtifact ? (
                <div id="workspace-artifact-actions" />
              ) : (
                <>
                  {detail?.record.runKind === "ad-hoc" &&
                    detail.record.endedAt &&
                    !location.pathname.endsWith("/method") && (
                      <Button variant="ghost" onClick={() => nav(`runs/${id}/method`)}>
                        <FilePlus size={13} />
                        {t("pages.runs.methods.turnInto")}
                      </Button>
                    )}
                  <Button
                    disabled={!detail}
                    onClick={() => start(run?.project, stepFlow.id, detail)}
                  >
                    <Activity size={13} />
                    {t("app.shell.reRun")}
                  </Button>
                  <Button
                    onClick={() => {
                      saveFile("run-" + id + ".json", detail);
                    }}
                  >
                    <Download size={13} />
                    {t("app.shell.exportRecord")}
                  </Button>
                </>
              ))}
            {section === "agents" && !id && (
              <Button variant="primary" onClick={newAgent}>
                <Plus size={13} />
                {t("app.shell.newAgent")}
              </Button>
            )}
            {section === "agents" &&
              id &&
              !agentEditor &&
              !location.pathname.endsWith("/delete") && (
                <>
                  <Button
                    variant="workspaceIcon"
                    className="text-destructive-foreground"
                    aria-label={t("pages.agents.remove.row", { name: selectedAgent.name })}
                    onClick={() => setRemovingAgent(true)}
                  >
                    <Trash2 size={13} />
                  </Button>
                  <Button
                    onClick={() => {
                      setAgentDraft({
                        ...structuredClone(selectedAgent),
                        reactTools: botTools(selectedAgent),
                        id: crypto.randomUUID(),
                        name: selectedAgent.name + "-copy",
                        version: 0,
                      });
                      nav("agent-new");
                    }}
                  >
                    <Copy size={13} />
                    {t("app.shell.duplicateAgent")}
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => {
                      setAgentDraft(structuredClone(selectedAgent));
                      nav("agents/" + id + "/edit");
                    }}
                  >
                    <Pencil size={13} />
                    {t("app.shell.editAgent")}
                  </Button>
                </>
              )}
            {section === "new" && (
              <Button
                className="max-[760px]:h-auto max-[760px]:min-h-0 max-[760px]:border-0 max-[760px]:bg-transparent max-[760px]:px-0! max-[760px]:text-[12.5px]!"
                onClick={() => nav("runs")}
              >
                {t("app.shell.cancel")}
              </Button>
            )}
          </div>
        </header>
        <main
          id="workspace-main"
          tabIndex={-1}
          className={
            "group/workspace-content [[data-density=compact]_&]:py-[16px] [[data-density=airy]_&]:py-[36px] p-[24px_28px_30px] [flex:1] max-w-[1750px] w-full m-[auto] min-[1650px]:p-[32px_40px] max-[1200px]:p-[22px] max-[760px]:p-[20px_16px_26px]" +
            (section === "runs" && id
              ? " [main&]:p-[18px_20px]"
              : section === "new"
                ? " [main&]:pt-[26px] max-[760px]:[main&]:p-[14px_16px_20px]"
                : "")
          }
        >
          {persistenceError && (
            <div
              role="alert"
              className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
            >
              {t("app.shell.configurationWasNotSaved")} {persistenceError}
              {t("app.shell.reloadToReconcileWithTheService")}
            </div>
          )}
          {connectionError && (
            <div
              role="alert"
              className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
            >
              {connectionError}
            </div>
          )}
          {legacyAvailable && (
            <div className="group/workspace-inline-note flex items-start gap-[8px] text-subtle-foreground bg-secondary [border:1px_solid_var(--line)] rounded-[7px] p-[10px] text-[10px] leading-[1.7] m-[12px_0] [&_>_svg]:shrink-0 [&_>_svg]:mt-[2px] [&_>_svg]:text-muted-foreground">
              {t("app.shell.existingBrowserOnlyProjectConfigurationIsAvailableTheOriginal")}
              <Button onClick={importLocal}>
                {t("app.shell.importLocalConfigurationIntoSqlite")}
              </Button>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
            >
              <TriangleAlert size={14} />
              {error}
              <Button
                variant="workspaceIcon"
                aria-label={t("app.shell.dismissError")}
                onClick={() => setError("")}
              >
                <X size={14} />
              </Button>
            </div>
          )}
          <Outlet context={context} />
        </main>
        <footer
          className={
            section === "new"
              ? "hidden"
              : "group/workspace-footer m-[0_28px] p-[15px_0] [border-top:1px_solid_var(--line)] flex items-center justify-between gap-[15px] text-muted-foreground [font:8px_var(--mono)] [&_>_button]:[background:none] [&_>_button]:[border:0] [&_>_button]:p-[0] [&_>_button]:[font:8px_var(--mono)] [&_>_button]:text-muted-foreground max-[760px]:m-[0_16px] max-[760px]:p-[15px_0] max-[760px]:flex-wrap max-[760px]:text-[7px] max-[760px]:[&_>_span]:hidden"
          }
        >
          <span>{t("app.shell.workflowIsTheContractTheRunIsTheReceipt")}</span>
        </footer>
      </div>
      <Input
        ref={fileRef}
        className="group/workspace-hidden absolute w-[1px] h-[1px] p-[0] m-[-1px] overflow-hidden [clip:rect(0,_0,_0,_0)] whitespace-nowrap [border:0] [&[data-slot=input]]:hidden"
        type="file"
        accept=".flow,.json"
        aria-label={t("app.shell.importWorkflowBundle")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importFile(f);
          e.target.value = "";
        }}
      />
      {notice && (
        <div
          role="status"
          className="group/workspace-toast fixed bottom-[28px] left-[50%] [transform:translateX(-50%)] flex items-center gap-[10px] p-[14px_20px] bg-accent [border:1px_solid_var(--line-strong)] rounded-[8px] text-foreground text-[11px] [box-shadow:0_10px_50px_var(--shadow)] z-[80] max-w-[calc(100vw_-_30px)] [&_svg]:shrink-0 [&_svg]:text-accent-label max-[760px]:w-[calc(100%_-_28px)] max-[760px]:text-[10px] max-[760px]:leading-[1.8] max-[760px]:bottom-[16px]"
        >
          <Check size={15} />
          {notice}
        </div>
      )}
      {drawer && (
        <Modal
          title={t("app.shell.stepTitle", { id: drawer.id, name: drawer.name })}
          onClose={() => setDrawer(null)}
          drawer
        >
          <StepInspector
            step={drawer}
            agent={(detail?.workflow?.studioSnapshot?.agents || store.agents).find(
              (a) => a.id === drawer.agentId,
            )}
            detail={detail}
            onTrace={() => {
              setDrawer(null);
              setDialog("trace");
            }}
          />
        </Modal>
      )}
      {dialog && (
        <Modal
          title={
            {
              "new-flow": t("pages.workflows.list.newWorkflow"),
              "workflow-library": t("pages.workflows.create.library"),
              export: t("app.shell.exportTitle", { name: selected.name }),
              import: t("app.shell.importWorkflowBundle"),
              profile: t("app.shell.profileAndPreferences"),
              "environment-settings": t("app.settings.settings"),
              shortcuts: t("app.settings.shortcuts"),
              session: store.profile.signedIn
                ? t("app.shell.signOut")
                : t("app.shell.useLocalProfile"),
              runtime: t("app.shell.localRuntime"),
              project: t(
                projectDraft && projectDraft.name === "" && projectDraft.source.kind === "local"
                  ? "pages.projects.add.title"
                  : "app.shell.projectConfiguration",
              ),
              "delete-flow": t("app.shell.deleteWorkflow"),
              "delete-agent": t("app.shell.deleteAgentTitle", {
                name: selectedAgent?.name,
              }),
              "delete-project": t("app.shell.removeProjectTitle", { name: projectDraft?.name }),
              trace: t("app.shell.runEventTrace"),
              stop: t("app.shell.stopThisRun"),
            }[dialog] || dialog
          }
          onClose={() => setDialog("")}
          drawer={dialog === "trace"}
          wide={dialog === "export"}
          compact={dialog === "delete-flow"}
          design={
            dialog === "delete-project"
              ? "project-removal"
              : dialog === "project" && projectDraft?.name === ""
                ? "project"
                : dialog === "profile" || dialog === "environment-settings"
                  ? "preferences"
                  : dialog === "shortcuts"
                    ? "shortcuts"
                    : dialog === "session"
                      ? "session"
                      : undefined
          }
        >
          {dialog === "project" &&
            projectDraft &&
            (projectDraft.name === "" && projectDraft.source.kind === "remote" ? (
              <RemoteProjectCreate
                onClose={() => setDialog("")}
                onLocal={() =>
                  setProjectDraft({ ...projectDraft, source: { kind: "local", localPath: "" } })
                }
                onExisting={(projectId) => {
                  setDialog("");
                  setChosenProject(projectId);
                  nav("runs?project=" + projectId);
                }}
              />
            ) : projectDraft.name === "" && projectDraft.source.kind === "local" ? (
              <NewProject
                key={projectDraft.id}
                project={projectDraft}
                projects={store.projects}
                onClose={() => setDialog("")}
                onRemote={() =>
                  setProjectDraft({
                    ...projectDraft,
                    source: {
                      kind: "remote",
                      remoteUrl: "",
                      provider: "github",
                      defaultRef: "HEAD",
                    },
                  })
                }
                onOpenExisting={(projectId) => {
                  setChosenProject(projectId);
                  setDialog("");
                  nav("runs?project=" + projectId);
                }}
                onSave={async (project) => {
                  const saved = await update({
                    projects: store.projects.some((p) => p.id === project.id)
                      ? store.projects.map((p) => (p.id === project.id ? project : p))
                      : [...store.projects, project],
                  });
                  if (!saved) return false;
                  setChosenProject(project.id);
                  setDialog("");
                  nav("runs?project=" + project.id);
                  setNotice(t("app.shell.projectSavedNoFilesOnDiskWereChanged"));
                  return true;
                }}
              />
            ) : (
              <ProjectEditor
                key={projectDraft.id}
                project={projectDraft}
                onSave={async (project) => {
                  const saved = await update({
                    projects: store.projects.some((p) => p.id === project.id)
                      ? store.projects.map((p) => (p.id === project.id ? project : p))
                      : [...store.projects, project],
                  });
                  if (!saved) return;
                  setChosenProject(project.id);
                  setDialog("");
                  setNotice(t("app.shell.projectSavedNoFilesOnDiskWereChanged"));
                }}
              />
            ))}
          {["profile", "environment-settings"].includes(dialog) && (
            <SettingsPanel
              profile={store.profile}
              onClose={() => setDialog("")}
              onSignOut={() => setDialog("session")}
              onProfileSave={(p) => {
                update({ profile: { ...p, signedIn: true } });
                setDialog("");
                setNotice(t("app.shell.localProfileSavedOnThisDevice"));
              }}
            />
          )}
          {dialog === "shortcuts" && <Shortcuts onClose={() => setDialog("")} />}
          {dialog === "session" && (
            <SignOutDialog
              identity={store.profile.email || store.profile.name}
              signedIn={store.profile.signedIn}
              running={
                rows.filter(
                  (r) =>
                    !r.endedAt && ["starting", "running", "awaiting_approval"].includes(r.state),
                ).length
              }
              onCancel={() => setDialog("")}
              onConfirm={() => {
                update({ profile: { ...store.profile, signedIn: !store.profile.signedIn } });
                setDialog("");
                setNotice(
                  store.profile.signedIn
                    ? t("app.shell.signedOutOfTheLocalProfile")
                    : t("app.shell.localProfileActive"),
                );
              }}
            />
          )}
          {dialog === "runtime" && (
            <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
              <Pill tone={runtime ? "pass" : "review"}>
                {runtime
                  ? t("app.shell.localServiceConnectedVariant2")
                  : t("app.shell.localServiceUnavailableVariant2")}
              </Pill>
              <p>
                {t("app.shell.nodeJsApiOn1270014173")}
                <code>{t("app.shell.npmRunServer")}</code> {t("app.shell.ifItIsDisconnected")}
              </p>
              <p>{t("app.shell.codexAndClaudeAdaptersExecuteScopedMcpCapabilitiesExecutable")}</p>
              <p>
                {t(
                  "app.shell.agentContractsAreEditableAndExportableUnsupportedExecutionConfigurations",
                )}
              </p>
            </div>
          )}
          {(dialog === "new-flow" || dialog === "workflow-library") && (
            <WorkflowCreate context={context} library={dialog === "workflow-library"} />
          )}
          {dialog === "export" && <WorkflowExport context={context} />}
          {dialog === "import" && bundle && (
            <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
              <p>
                <b>{bundle.workflow.name}</b> · v1.{bundle.workflow.version} ·{" "}
                {bundle.workflow.steps.length} {t("app.shell.steps")} {bundle.agents.length}{" "}
                {t("app.shell.bundledAgents")}
              </p>
              <p>{t("app.shell.bundledAgentsAreCopiedAsIndependentDefinitionsExistingLocal")}</p>
              {[...new Set(bundle.workflow.steps.map((s) => s.agentId).filter(Boolean))]
                .filter(
                  (id) =>
                    !bundle.agents.some((a) => a.id === id) &&
                    !store.agents.some((a) => a.id === id && !a.archived),
                )
                .map((id) => (
                  <label key={id}>
                    {t("app.shell.missingAgent")} {id}
                    <NativeSelect
                      value={importMap[id] || ""}
                      onChange={(e) => setImportMap((m) => ({ ...m, [id]: e.target.value }))}
                    >
                      <option value="">{t("app.shell.mapToAnExistingAgent")}</option>
                      {store.agents
                        .filter((a) => !a.archived)
                        .map((a) => (
                          <option value={a.id} key={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </NativeSelect>
                  </label>
                ))}
              {persistenceError && (
                <div
                  role="alert"
                  className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
                >
                  {t("app.shell.configurationWasNotSaved")} {persistenceError}
                  {t("app.shell.reloadToReconcileWithTheService")}
                </div>
              )}
              {connectionError && (
                <div
                  role="alert"
                  className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
                >
                  {connectionError}
                </div>
              )}
              {legacyAvailable && (
                <div className="group/workspace-inline-note flex items-start gap-[8px] text-subtle-foreground bg-secondary [border:1px_solid_var(--line)] rounded-[7px] p-[10px] text-[10px] leading-[1.7] m-[12px_0] [&_>_svg]:shrink-0 [&_>_svg]:mt-[2px] [&_>_svg]:text-muted-foreground">
                  {t("app.shell.existingBrowserOnlyProjectConfigurationIsAvailableTheOriginal")}
                  <Button onClick={importLocal}>
                    {t("app.shell.importLocalConfigurationIntoSqlite")}
                  </Button>
                </div>
              )}
              {error && (
                <div
                  role="alert"
                  className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
                >
                  {error}
                </div>
              )}
              <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
                <div />
                <Button variant="primary" onClick={finishImport}>
                  {t("app.shell.validateAndImport")}
                  <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          )}
          {dialog === "delete-flow" && <WorkflowDelete context={context} />}
          {dialog === "delete-agent" && selectedAgent && (
            <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
              <p>{t("app.shell.deletingAnAgentIsAContractChangeNotA")}</p>
              <Panel title={t("app.shell.whatHappens")}>
                <ul>
                  <li>
                    {store.flows.reduce(
                      (n, f) => n + f.steps.filter((s) => s.agentId === selectedAgent.id).length,
                      0,
                    )}{" "}
                    {t("app.shell.stepsNeedReassignment")}
                  </li>
                  <li>{t("app.shell.historicalRunsRetainTheOriginalAgentVersion")}</li>
                  <li>
                    {selectedAgent.skills.length} {t("app.shell.skillsLeaveWithThisDefinition")}
                  </li>
                </ul>
              </Panel>
              <label>
                {t("app.shell.reassignBoundStepsTo")}
                <NativeSelect value={reassign} onChange={(e) => setReassign(e.target.value)}>
                  <option value="">{t("app.shell.chooseAnAgent")}</option>
                  {store.agents
                    .filter((a) => a.id !== selectedAgent.id && !a.archived)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </NativeSelect>
              </label>
              <label>
                {t("app.shell.type")}
                {selectedAgent.name}
                {t("app.shell.toConfirm")}
                <Input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} />
              </label>
              <div className="group/workspace-form-actions flex items-center gap-[8px] p-[18px_0_0] flex-wrap [&_>_div:empty]:[flex:1] [&_button]:text-[11px]">
                <Button
                  onClick={() => {
                    update({
                      agents: store.agents.map((a) =>
                        a.id === selectedAgent.id ? { ...a, archived: true } : a,
                      ),
                    });
                    setDialog("");
                    nav("agents");
                  }}
                >
                  {t("app.shell.archiveInstead")}
                </Button>
                <div />
                <Button
                  variant="workspaceDanger"
                  disabled={deleteText !== selectedAgent.name || !reassign}
                  onClick={() => {
                    update({
                      agents: store.agents.filter((a) => a.id !== selectedAgent.id),
                      flows: store.flows.map((f) => ({
                        ...f,
                        version: f.steps.some((s) => s.agentId === selectedAgent.id)
                          ? f.version + 1
                          : f.version,
                        steps: f.steps.map((s) =>
                          s.agentId === selectedAgent.id ? { ...s, agentId: reassign } : s,
                        ),
                      })),
                    });
                    setDialog("");
                    nav("agents");
                  }}
                >
                  {t("app.shell.deleteAgent")}
                </Button>
              </div>
            </div>
          )}
          {dialog === "delete-project" && projectDraft && (
            <RemoveProjectDialog
              name={projectDraft.name}
              folders={projectDraft.source.kind === "local" ? 1 : 0}
              finishedRuns={
                rows.filter((row) => row.project === projectDraft.id && !!row.endedAt).length
              }
              onCancel={() => setDialog("")}
              onConfirm={async () => {
                const saved = await context.setStore((current) => ({
                  ...current,
                  projects: current.projects.filter((project) => project.id !== projectDraft.id),
                }));
                if (!saved) return false;
                setDialog("");
                if (chosenProject === projectDraft.id) setChosenProject("");
                return true;
              }}
            />
          )}
          {dialog === "trace" && (
            <ContentViewer content={JSON.stringify(detail?.events || [], null, 2)} kind="runtime" />
          )}
          {dialog === "stop" && (
            <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
              <p>{t("app.shell.stopTheOwnedProcessesAndRetainPartialEvidenceLater")}</p>
              <Button
                variant="workspaceDanger"
                disabled={!detail || !!detail.record.endedAt}
                onClick={async () => {
                  try {
                    await api("/api/runs/" + id + "/stop", { idempotencyKey: crypto.randomUUID() });
                    await client.invalidateQueries({ queryKey: keys.runs });
                    await client.invalidateQueries({ queryKey: keys.run(id) });
                    setDialog("");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {t("app.shell.stopRun")}
              </Button>
            </div>
          )}
        </Modal>
      )}
      {removingAgent && selectedAgent && (
        <RemoveAgentDialog
          controller={context}
          agent={selectedAgent}
          onClose={() => setRemovingAgent(false)}
        />
      )}
    </div>
  );
}
