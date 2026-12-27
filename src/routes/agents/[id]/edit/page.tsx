import { ArrowDown, ArrowUp, Check, GripVertical, Plus, Settings2, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { AgentSkillLibrary } from "@/components/workspace/agent-skill-library";
import { AgentTokens } from "@/components/workspace/agent-tokens";
import { SkillExecutionEditor } from "@/components/workspace/capabilities";
import { DraftNotice } from "@/components/workspace/draft-guard";
import { PageHeading, SideColumn, WorkspaceColumns } from "@/components/workspace/page";
import { RemoveAgentDialog } from "@/components/workspace/remove-agent-dialog";
import { Panel } from "@/components/workspace/ui";
import { useSessionDraft } from "@/hooks/use-session-draft";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { type Agent, AgentSchema } from "@/lib/workflow-model";
import { botTools } from "@/shared/bot-tools.mts";
import { AgentEditorDraft } from "@/shared/editor-drafts.mts";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";
export function AgentEditor({
  agent,
  agents,
  librarySkills = [],
  onImportLibrary,
  onSave,
  onCancel,
}: {
  agent: Agent;
  agents: Agent[];
  librarySkills?: Agent["skills"];
  onImportLibrary?: (skills: Agent["skills"]) => Promise<boolean>;
  onSave: (a: Agent) => unknown;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  const session = useSessionDraft(`agent:${agent.id}:${agent.version}`, agent, AgentEditorDraft);
  const { draft, setDraft } = session;
  const [source, setSource] = useState<string | null>(
    agent.version === 0 && !session.restored
      ? agent.name
        ? agents.find((candidate) => `${candidate.name}-copy` === agent.name)?.id || null
        : "blank"
      : null,
  );
  const draggedSkill = useRef<number | null>(null);
  const templates = agents
    .filter((candidate) => !candidate.archived && candidate.id !== agent.id)
    .sort((a, b) => {
      const priority = (id: string) => (id === "verifier" ? 0 : id === "locator" ? 1 : 2);
      return priority(a.id) - priority(b.id);
    })
    .slice(0, 2);
  const [removingAgent, setRemovingAgent] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionsHost, setActionsHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setActionsHost(document.getElementById("workspace-editor-actions"));
  }, []);
  // Reordering only changes the draft; save creates the next immutable contract version.
  function moveSkill(from: number, to: number) {
    if (to < 0 || to >= draft.skills.length) return;
    const skills = [...draft.skills];
    const [skill] = skills.splice(from, 1);
    skills.splice(to, 0, skill);
    patch({ skills });
  }
  function patch(p: Partial<Agent>) {
    setDraft((d) => ({ ...d, ...p }));
  }
  function submit() {
    const parsed = AgentSchema.safeParse({
      ...draft,
      version: agent.version + 1,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setSaving(true);
    void session
      .save(() => onSave(parsed.data))
      .catch((error: Error) => setError(error.message))
      .finally(() => setSaving(false));
  }
  return (
    <WorkspaceColumns
      variant="form"
      data-testid="agent-editor-design"
      className="[&_[class~='group/workspace-panel']]:mt-0! [&_[class~='group/workspace-panel-action']:empty]:hidden [&_label]:m-0 [&_label]:font-normal [&_input]:mt-0 [&_input]:font-normal [&_input]:shadow-none [&_[data-skill-field]]:[background:transparent] min-[1201px]:grid-cols-[minmax(0,1fr)_344px] min-[1201px]:gap-[28px] [&_[class~='group/workspace-panel']]:rounded-[10px] [&_[class~='group/workspace-panel-head']]:border-b [&_[class~='group/workspace-panel-head']]:border-border [&_[class~='group/workspace-panel-head']_>_span]:ml-auto [&_[class~='group/workspace-panel-head']_>_span]:text-[9px]"
    >
      <div className="flex min-w-0 flex-col gap-[18px] [&_>_*]:m-0">
        <DraftNotice
          restored={session.restored}
          unavailable={session.unavailable}
          onDiscard={session.discard}
        />
        <PageHeading className="mb-0 [&_h1]:text-[22px] [&_h1]:leading-[27px] [&_h1]:tracking-[-0.6px] [&_>_p]:text-[11px] [&_>_p]:leading-[1.6]">
          <h1>
            {agent.version > 0
              ? t("pages.agents.editor.editTitle", { name: agent.name })
              : t("pages.agents.editor.newAgent")}
            <span className="rounded-full bg-accent px-2 py-[3px] font-mono text-[9px] font-normal leading-[12px] tracking-normal text-muted-foreground">
              {t(
                agent.version === 0
                  ? "pages.agents.editor.draftUnused"
                  : "pages.agents.editor.draftFutureRunsOnly",
              )}
            </span>
          </h1>
          <p>{t("pages.agents.editor.nameItBoundItsToolsThenDeclareTheSkills")}</p>
        </PageHeading>
        {error && (
          <div
            role="alert"
            className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
          >
            {error}
          </div>
        )}
        <Panel title={t("pages.agents.editor.identity")}>
          <div className="divide-y divide-border">
            {(["name", "purpose"] as const).map((key) => (
              <label
                key={key}
                className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 px-[14px] py-2 max-[760px]:grid-cols-[70px_minmax(0,1fr)]"
              >
                <span className="font-mono text-[9px] text-muted-foreground">
                  {t(`pages.agents.editor.${key}`)}
                </span>
                <Input
                  aria-label={t(`pages.agents.editor.${key}`)}
                  className="h-[28px] min-h-0 rounded-md bg-secondary px-[9px] py-0 font-mono text-[10px] md:text-[10px]"
                  value={draft[key]}
                  onChange={(event) => patch({ [key]: event.target.value })}
                />
              </label>
            ))}
          </div>
        </Panel>
        <Panel
          title={t("pages.agents.editor.capabilityBoundary")}
          meta={t("pages.agents.editor.declaredForACompatibleRuntime")}
        >
          <div className="divide-y divide-border">
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 px-[14px] py-2 max-[760px]:grid-cols-[70px_minmax(0,1fr)]">
              <span className="font-mono text-[9px] text-muted-foreground">
                {t("modules.agentCapabilities.runtime")}
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 [&_>_[data-slot=native-select-wrapper]]:w-[130px]">
                <NativeSelect
                  aria-label={t("modules.agentCapabilities.runtime")}
                  value={draft.runtime}
                  onChange={(e) => patch({ runtime: e.target.value as Agent["runtime"] })}
                  className="h-[25px] min-h-0 py-0 text-[10px]"
                >
                  <option value="codex">Codex CLI</option>
                  <option value="claude">Claude Code CLI</option>
                </NativeSelect>
                <label className="inline-flex min-w-0 items-center gap-1 rounded-[5px] border border-border bg-secondary px-2 font-mono text-[9px]">
                  {t("pages.workflows.editor.model")} ·
                  <Input
                    aria-label={t("pages.workflows.editor.model")}
                    className="h-[23px] min-h-0 w-[110px] border-0 bg-transparent px-0 py-0 text-[10px] md:text-[10px]"
                    value={draft.model}
                    placeholder={t("pages.agents.editor.localDefault")}
                    onChange={(e) => patch({ model: e.target.value })}
                  />
                </label>
                <span className="ml-auto font-mono text-[9px] text-muted-foreground">
                  {t("pages.agents.editor.runtimeMapping")}
                </span>
              </div>
            </div>
            {(["tools", "allowlist"] as const).map((key) => (
              <AgentTokens
                key={key}
                label={t(`pages.agents.detail.${key}`)}
                values={draft[key]}
                onChange={(values) => patch({ [key]: values })}
              />
            ))}
            {(["context", "timeout", "writes"] as const).map((key) => (
              <label
                key={key}
                className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 px-[14px] py-2 max-[760px]:grid-cols-[70px_minmax(0,1fr)]"
              >
                <span className="font-mono text-[9px] text-muted-foreground">
                  {t(key === "timeout" ? "pages.agents.detail.time" : `pages.agents.editor.${key}`)}
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <Input
                    aria-label={t(
                      key === "timeout"
                        ? "pages.agents.editor.timeCapMinutes"
                        : `pages.agents.editor.${key}`,
                    )}
                    type={key === "timeout" ? "number" : "text"}
                    min={key === "timeout" ? 1 : undefined}
                    max={key === "timeout" ? 60 : undefined}
                    style={{
                      width: `${Math.max(7, String(draft[key]).length + 3)}ch`,
                      maxWidth: "100%",
                    }}
                    className="h-[23px] min-h-0 rounded-[5px] bg-secondary px-2 py-0 font-mono text-[10px] md:text-[10px]"
                    value={draft[key]}
                    onChange={(event) =>
                      patch({
                        [key]: key === "timeout" ? Number(event.target.value) : event.target.value,
                      })
                    }
                  />
                  {key === "timeout" && (
                    <span className="font-mono text-[9px] text-muted-foreground">
                      {t("pages.agents.detail.minCap")}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </Panel>
        <Panel
          title={t("pages.agents.editor.skills")}
          meta={t("pages.agents.editor.skillsReorder", { count: draft.skills.length })}
        >
          {draft.skills.map((s, i) => (
            <fieldset
              aria-label={s.name}
              className="group/skill group/workspace-skill-edit relative flex items-start gap-[9px] border-b border-border px-[14px] py-2 last:border-b-0"
              onDragOver={(event) => {
                if (draggedSkill.current !== null) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (draggedSkill.current !== null) moveSkill(draggedSkill.current, i);
                draggedSkill.current = null;
              }}
              key={s.id}
            >
              <button
                type="button"
                draggable
                onDragStart={(event) => {
                  draggedSkill.current = i;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", s.id);
                }}
                onDragEnd={() => {
                  draggedSkill.current = null;
                }}
                aria-label={t("pages.agents.editor.dragSkill", { number: i + 1 })}
                className="mt-1 shrink-0 cursor-grab [border:0] [background:transparent] p-0 text-muted-foreground active:cursor-grabbing"
              >
                <GripVertical className="size-3" />
              </button>
              <div className="min-w-0 flex-1">
                <Input
                  data-skill-field
                  className="h-[15px] min-h-0 rounded-sm [border:0] [background:transparent] p-0 text-[10.5px] leading-[15px] md:text-[10.5px] shadow-none focus-visible:ring-1"
                  aria-label={t("pages.agents.editor.skillNameLabel", { number: i + 1 })}
                  placeholder={t("pages.agents.editor.nameTheSkill")}
                  value={s.name}
                  onChange={(e) =>
                    patch({
                      skills: draft.skills.map((x) =>
                        x.id === s.id ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
                <Input
                  data-skill-field
                  className="h-[13px] min-h-0 rounded-sm [border:0] [background:transparent] p-0 font-mono text-[8.5px] leading-[13px] md:text-[8.5px] text-muted-foreground shadow-none focus-visible:ring-1"
                  aria-label={t("pages.agents.editor.skillDescriptionLabel", {
                    number: i + 1,
                  })}
                  placeholder={t("pages.agents.editor.describeWhatItMayTouch")}
                  value={s.description}
                  onChange={(e) =>
                    patch({
                      skills: draft.skills.map((x) =>
                        x.id === s.id ? { ...x, description: e.target.value } : x,
                      ),
                    })
                  }
                />
                <details className="mt-1 text-[9px] [&:not([open])]:absolute [&:not([open])]:right-[64px] [&:not([open])]:top-2">
                  <summary
                    className="w-fit cursor-pointer list-none text-muted-foreground opacity-0 group-hover/skill:opacity-100 focus-visible:opacity-100 [[open]_&]:opacity-100 max-[760px]:opacity-100"
                    aria-label={t("modules.skills.editor.execution")}
                  >
                    <Settings2 className="size-3" />
                  </summary>
                  <SkillExecutionEditor
                    skill={s}
                    onChange={(next) =>
                      patch({ skills: draft.skills.map((x) => (x.id === s.id ? next : x)) })
                    }
                  />
                </details>
              </div>
              <div className="flex shrink-0 flex-col gap-0 opacity-0 group-hover/skill:opacity-100 group-focus-within/skill:opacity-100 max-[760px]:opacity-100">
                <Button
                  variant="workspaceIcon"
                  className="size-[14px] min-h-0 p-0"
                  disabled={i === 0}
                  aria-label={t("pages.agents.editor.moveUp", { number: i + 1 })}
                  onClick={() => moveSkill(i, i - 1)}
                >
                  <ArrowUp size={12} />
                </Button>
                <Button
                  variant="workspaceIcon"
                  className="size-[14px] min-h-0 p-0"
                  disabled={i === draft.skills.length - 1}
                  aria-label={t("pages.agents.editor.moveDown", { number: i + 1 })}
                  onClick={() => moveSkill(i, i + 1)}
                >
                  <ArrowDown size={12} />
                </Button>
              </div>
              <Button
                variant="workspaceIcon"
                aria-label={t("pages.agents.editor.removeSkill") + (i + 1)}
                onClick={() => patch({ skills: draft.skills.filter((x) => x.id !== s.id) })}
              >
                <X size={14} />
              </Button>
            </fieldset>
          ))}
          <div className="px-[14px] py-[9px] [&_button]:font-mono [&_button]:text-[9px] [&_button]:text-accent-label">
            <AgentSkillLibrary
              existingSkills={librarySkills}
              row
              agents={agents}
              onImport={(skills) => onImportLibrary?.(skills) ?? false}
            />
          </div>
          <Button
            className={
              "group/workspace-table-add flex min-h-0 w-full justify-start gap-[7px] rounded-none [border:0] [background:transparent] px-[14px] py-[9px] text-[9px] leading-[13px] text-accent-label max-[760px]:whitespace-normal max-[760px]:text-left"
            }
            onClick={() =>
              patch({
                skills: [
                  ...draft.skills,
                  {
                    id: crypto.randomUUID(),
                    name: t("pages.agents.editor.newSkill"),
                    description: "",
                  },
                ],
              })
            }
          >
            <Plus size={13} />
            {t("pages.agents.editor.addSkillNameItThenDescribeWhatItMay")}
          </Button>
        </Panel>
        {actionsHost ? (
          createPortal(
            <div className="flex items-center justify-end gap-2">
              {agent.version > 0 && (
                <Button
                  variant="workspaceIcon"
                  className="text-destructive-foreground"
                  aria-label={t("pages.agents.remove.row", { name: agent.name })}
                  onClick={() => setRemovingAgent(true)}
                >
                  <Trash2 size={13} />
                </Button>
              )}
              <div />
              <Button
                onClick={() => {
                  session.clear();
                  onCancel();
                }}
              >
                {t("pages.agents.editor.cancel")}
              </Button>
              <Button variant="primary" disabled={saving} onClick={submit}>
                <Check size={13} />
                {agent.version === 0
                  ? t("pages.agents.editor.createAgent")
                  : `${t("pages.agents.editor.saveAgentV")}${agent.version + 1}`}
              </Button>
            </div>,
            actionsHost,
          )
        ) : (
          <div className="flex items-center justify-end gap-2">
            <div />
            <Button
              onClick={() => {
                session.clear();
                onCancel();
              }}
            >
              {t("pages.agents.editor.cancel")}
            </Button>
            <Button variant="primary" disabled={saving} onClick={submit}>
              <Check size={13} />
              {agent.version === 0
                ? t("pages.agents.editor.createAgent")
                : `${t("pages.agents.editor.saveAgentV")}${agent.version + 1}`}
            </Button>
          </div>
        )}
      </div>
      <SideColumn className="gap-3">
        <Panel
          title={t("pages.agents.editor.startFrom")}
          meta={t("pages.agents.editor.sourceOptions", { count: templates.length + 1 })}
          className="[&_[class~='group/workspace-panel-head']_h2]:font-mono [&_[class~='group/workspace-panel-head']_h2]:text-[9px] [&_[class~='group/workspace-panel-head']_h2]:font-normal [&_[class~='group/workspace-panel-head']_h2]:tracking-[0.9px]"
        >
          <div role="radiogroup" aria-label={t("pages.agents.editor.startFrom")}>
            {[null, ...templates].map((template) => {
              const selected = source === (template?.id || "blank");
              return (
                <label
                  key={template?.id || "blank"}
                  className={
                    "flex cursor-pointer items-center gap-2 border-b border-border px-[14px] py-[9px] last:border-b-0 " +
                    (selected ? "bg-accent-tint-soft" : "")
                  }
                >
                  <input
                    type="radio"
                    name="agent-source"
                    value={template?.id || "blank"}
                    checked={selected}
                    className="size-[10px]! shrink-0 p-0! m-0! accent-primary"
                    onChange={() => {
                      setSource(template?.id || "blank");
                      setDraft(
                        template
                          ? {
                              ...structuredClone(template),
                              reactTools: botTools(template),
                              id: agent.id,
                              name: draft.name || template.name + "-copy",
                              version: agent.version,
                              archived: false,
                            }
                          : {
                              ...structuredClone(agent),
                              name: "",
                              purpose: "",
                              tools: [],
                              allowlist: [],
                              context: "isolated",
                              timeout: 10,
                              writes: "none",
                              skills: [],
                              mcpBindings: [],
                              model: "",
                            },
                      );
                    }}
                  />
                  <span className="min-w-0">
                    <span
                      className={
                        "block text-[10.5px] leading-[14px] " +
                        (selected ? "text-accent-label" : "")
                      }
                    >
                      {template
                        ? `${t("pages.agents.editor.copyOf")} ${template.name}`
                        : t("pages.agents.editor.blankAgent")}
                    </span>
                    <span className="mt-0.5 block font-mono text-[8.5px] leading-[12px] text-muted-foreground">
                      {t(
                        template
                          ? "pages.agents.editor.copyContractHint"
                          : "pages.agents.editor.blankHint",
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </Panel>
        <div className="rounded-[10px] border border-border bg-secondary px-3 py-[10px]">
          <h2 className="text-[10.5px] leading-[14px] font-semibold">
            {t("pages.agents.editor.whatItStillCanTDo")}
          </h2>
          <p className="mt-[5px] text-[10px] leading-[1.55] text-subtle-foreground">
            {t("pages.agents.editor.noCredentialNoEnvValueNoWritesOutsideThe")}
          </p>
        </div>
      </SideColumn>
      {removingAgent && <RemoveAgentDialog agent={agent} onClose={() => setRemovingAgent(false)} />}
    </WorkspaceColumns>
  );
}
export default function Page() {
  const { agentDraft } = useWorkspaceUiStore(useShallow((s) => ({ agentDraft: s.agentDraft })));

  const { selectedAgent, store, saveAgent, nav, update } = useWorkspace();
  return (
    <AgentEditor
      key={(agentDraft || selectedAgent).id}
      agent={agentDraft || selectedAgent}
      agents={store.agents}
      librarySkills={store.skills}
      onImportLibrary={(skills) => update({ skills: [...(store.skills || []), ...skills] })}
      onSave={saveAgent}
      onCancel={() => nav("agents")}
    />
  );
}
