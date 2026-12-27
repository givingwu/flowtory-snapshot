import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AgentRuns } from "@/components/workspace/agent-runs";
import { AgentSkillLibrary } from "@/components/workspace/agent-skill-library";
import {
  DefinitionList,
  PageHeading,
  SideColumn,
  WorkspaceColumns,
} from "@/components/workspace/page";
import { RemoveSkillDialog, SkillEditorDialog } from "@/components/workspace/skill-dialogs";
import { Panel, Pill } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { displayValue } from "@/i18n";
import { agentReferences } from "@/lib/agent-usage";
import type { Agent } from "@/lib/workflow-model";
import { BotTool, type BotToolName, botTools } from "@/shared/bot-tools.mts";
export function AgentDetail({
  agent: a,
  used,
  onChange,
  agents,
  librarySkills = [],
  onImportLibrary,
  onFlow,
}: {
  agent: Agent;
  used: {
    id: string;
    name: string;
    count: number;
    steps?: string;
    skillIds?: string[];
  }[];
  onChange: (agent: Agent) => Promise<boolean>;
  agents: Agent[];
  librarySkills?: Agent["skills"];
  onImportLibrary?: (skills: Agent["skills"]) => Promise<boolean>;
  onFlow: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<Agent["skills"][number] | null>(null);
  const [removing, setRemoving] = useState<Agent["skills"][number] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const selectedTools = botTools(a);
  async function toggleTool(tool: BotToolName, enabled: boolean) {
    setPending(true);
    setError("");
    try {
      const reactTools = enabled
        ? [...selectedTools, tool]
        : selectedTools.filter((current) => current !== tool);
      await onChange({ ...a, reactTools, version: a.version + 1 });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function saveSkills(skills: Agent["skills"]) {
    setPending(true);
    setError("");
    try {
      const saved = await onChange({ ...a, skills, version: a.version + 1 });
      if (saved) {
        setEditing(null);
        setRemoving(null);
      }
      return saved;
    } catch (error) {
      setError((error as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  }
  function newSkill() {
    setEditing({
      id: crypto.randomUUID(),
      name: "",
      description: "",
      execution: { kind: "instructions", text: "" },
    });
  }

  return (
    <WorkspaceColumns className="min-[1201px]:grid-cols-[minmax(0,1fr)_344px] min-[1201px]:gap-[28px] [&_>aside]:gap-[12px] [&_section]:rounded-[10px]">
      <div className="grid content-start gap-[18px] [&_>_[class~='group/workspace-title']]:mb-0 [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-0">
        <PageHeading>
          <h1 className="font-mono">
            {a.name}
            <Pill>{displayValue(a.context, t)}</Pill>
            <span className="font-mono text-[10px] font-normal tracking-normal text-muted-foreground">
              {t("pages.agents.detail.summary", {
                version: a.version,
                workflows: used.length,
                skills: a.skills.length,
              })}
            </span>
            {a.archived && <Pill tone="review">{t("pages.agents.detail.archived")}</Pill>}
          </h1>
          <p className="text-[11.5px]! leading-[1.6]!">{a.purpose}</p>
        </PageHeading>
        <Panel
          title={t("pages.agents.detail.capabilityBoundary")}
          className="[&_>_[class~='group/workspace-panel-head']]:min-h-[40px]"
          meta={t("pages.agents.detail.declaredContractCannotBeRaisedByAStep")}
        >
          <DefinitionList className="group/workspace-agent-boundary m-0! grid-cols-[114px_minmax(0,1fr)] font-mono items-stretch gap-0 [&_dt]:border-t [&_dt]:border-border [&_dt]:py-[8.5px] [&_dt]:pl-[16px] [&_dt]:text-[10px] [&_dt]:leading-[14px] [&_dd]:border-t [&_dd]:border-border [&_dd]:py-[8.5px] [&_dd]:px-[16px] [&_dd]:text-[10.5px] [&_dd]:leading-[14px] [&_dd]:[font-family:inherit]">
            <dt>{t("modules.agentCapabilities.runtime")}</dt>
            <dd>
              {a.runtime === "claude" ? "Claude Code CLI" : "Codex CLI"} ·{" "}
              {t("pages.workflows.editor.model")}:{" "}
              {a.model || t("pages.agents.editor.localDefault")} ·{" "}
              {t("pages.agents.detail.mappedPerMachine")}
            </dd>
            <dt>{t("pages.agents.detail.tools")}</dt>
            <dd>{a.tools.join(" · ") || t("pages.agents.detail.noTools")}</dd>
            <dt>ReAct · MCP</dt>
            <dd className="min-w-0 break-words">
              <details>
                <summary className="cursor-pointer">
                  {selectedTools.join(" · ") || t("pages.agents.detail.noTools")}
                </summary>
                <p className="my-2 text-muted-foreground">{t("pages.agents.detail.gatewayHint")}</p>
                {BotTool.options
                  .filter((tool) => tool !== "write_file" || a.writes === "worktree")
                  .map((tool) => (
                    <label key={tool} className="flex items-center justify-between gap-2 py-1">
                      {tool}
                      <Switch
                        size="sm"
                        disabled={pending || a.archived}
                        checked={selectedTools.includes(tool)}
                        onCheckedChange={(enabled) => void toggleTool(tool, enabled)}
                      />
                    </label>
                  ))}
              </details>
            </dd>
            {a.mcpBindings.length > 0 && (
              <>
                <dt>MCP</dt>
                <dd className="break-words">
                  {a.mcpBindings
                    .map((binding) => binding.serverId + ": " + binding.tools.join(", "))
                    .join(" · ")}
                </dd>
              </>
            )}
            <dt>{t("pages.agents.detail.allowlist")}</dt>
            <dd>{a.allowlist.join(", ") || t("pages.agents.detail.noCommands")}</dd>
            <dt>{t("pages.agents.detail.context")}</dt>
            <dd>{displayValue(a.context, t)}</dd>
            <dt>{t("pages.agents.detail.time")}</dt>
            <dd>
              {a.timeout} {t("pages.agents.detail.minCap")}
            </dd>
            <dt>{t("pages.agents.detail.writes")}</dt>
            <dd>{displayValue(a.writes, t)}</dd>
          </DefinitionList>
        </Panel>
        <Panel
          title={t("pages.agents.detail.skills")}
          className="[&_>_[class~='group/workspace-panel-head']]:min-h-[40px]"
          meta={t("pages.agents.detail.valueEditableDeclaredNotDiscovered", {
            value0: a.skills.length,
          })}
          action={
            <AgentSkillLibrary
              agents={agents}
              existingSkills={librarySkills}
              triggerLabel={t("pages.agents.detail.scanFolders")}
              onImport={(skills) => {
                return onImportLibrary?.(skills) ?? false;
              }}
            />
          }
        >
          {a.skills.map((s) => (
            <div
              className={
                "group/workspace-skill flex items-start gap-[10px] [border-top:1px_solid_var(--line)] p-[9px_16px] [&_b]:block [&_b]:text-[11.5px] [&_b]:leading-[14px] [&_b]:font-normal [&_p]:text-[10px] [&_p]:leading-[12px] [&_p]:text-muted-foreground [&_p]:mt-[1px]"
              }
              key={s.id}
            >
              <Check
                size={13}
                aria-hidden="true"
                className={
                  s.enabled === false ? "shrink-0 text-muted-foreground" : "shrink-0 text-primary"
                }
              />
              <div className="min-w-0 flex-1 break-words">
                <b className={s.enabled === false ? "text-muted-foreground" : undefined}>
                  {s.name}
                </b>
                <p>{s.description}</p>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-[6px]">
                <Switch
                  size="sm"
                  aria-label={t("pages.agents.detail.enableSkill", { name: s.name })}
                  checked={s.enabled !== false}
                  disabled={pending}
                  onCheckedChange={(enabled) => {
                    void saveSkills(
                      a.skills.map((skill) => (skill.id === s.id ? { ...skill, enabled } : skill)),
                    );
                  }}
                />
                <Button
                  variant="workspaceIcon"
                  disabled={pending}
                  aria-label={t("pages.agents.detail.editSkill", { name: s.name })}
                  onClick={() => setEditing(structuredClone(s))}
                >
                  <Pencil size={12} />
                </Button>
                <Button
                  variant="workspaceIcon"
                  disabled={pending}
                  className="text-destructive"
                  aria-label={t("pages.agents.detail.deleteSkill", { name: s.name })}
                  onClick={() => {
                    setRemoving(s);
                  }}
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            </div>
          ))}
          <div className="border-t border-border px-4 py-1">
            <AgentSkillLibrary
              agents={agents}
              existingSkills={librarySkills}
              triggerLabel={t("pages.agents.detail.scanDescription")}
              onImport={(skills) => {
                return onImportLibrary?.(skills) ?? false;
              }}
            />
          </div>
          <Button
            className={
              "group/workspace-table-add flex min-h-[30px] w-full justify-start gap-[8px] rounded-none border-0 border-t border-border bg-transparent px-[16px] py-[8px] text-[9.5px] leading-[13px] text-subtle-foreground max-[760px]:whitespace-normal max-[760px]:text-left"
            }
            onClick={newSkill}
          >
            <Plus size={13} />
            {t("pages.agents.detail.newSkill")}
          </Button>
        </Panel>
        <div className="group/workspace-two-col grid grid-cols-[1fr_1fr] gap-[14px] [&_h2]:font-mono [&_h2]:text-[9px]! [&_h2]:font-normal! [&_h2]:tracking-[0.9px] [&_li]:font-mono [&_li]:text-[10.5px] [&_ul]:leading-[21px] [&_>_[class~='group/workspace-panel']_+_[class~='group/workspace-panel']]:mt-[0] max-[760px]:grid-cols-[1fr]">
          <Panel title={t("pages.agents.detail.input")}>
            <ul>
              <li>{t("pages.agents.detail.taskBrief")}</li>
              <li>{t("pages.agents.detail.acceptanceConditions")}</li>
              <li>{t("pages.agents.detail.approvedCommands")}</li>
              <li>{t("pages.agents.detail.priorEvidence")}</li>
            </ul>
          </Panel>
          <Panel title={t("pages.agents.detail.output")}>
            <ul>
              <li>{t("pages.agents.detail.stepArtifacts")}</li>
              <li>{t("pages.agents.detail.commandLogs")}</li>
              <li>{t("pages.agents.detail.evidenceMap")}</li>
              <li>{t("pages.agents.detail.limitations")}</li>
            </ul>
          </Panel>
        </div>
      </div>
      <SideColumn className="[&_[class~='group/workspace-panel-head']>h2]:font-mono [&_[class~='group/workspace-panel-head']>h2]:text-[9px] [&_[class~='group/workspace-panel-head']>h2]:font-normal [&_[class~='group/workspace-panel-head']>h2]:tracking-[0.9px] [&_[class~='group/workspace-panel-head']>h2]:text-muted-foreground [&_[class~='group/workspace-panel-head']]:justify-between">
        <Panel
          title={t("pages.agents.detail.usedIn")}
          meta={t("pages.agents.detail.valueWorkflows", { value0: used.length })}
        >
          {used.length ? (
            (showAll ? used : used.slice(0, 3)).map((f) => (
              <Button
                key={f.id}
                className="group/workspace-used-flow flex whitespace-normal h-auto min-h-[45px] w-full [border:0] rounded-[0] [background:none] p-[9px_15px] text-left justify-between [&_b]:text-[11px] [&_b]:font-normal [&_small]:block [&_small]:text-[9px] [&_small]:text-muted-foreground [&_small]:mt-[2px]"
                onClick={() => onFlow(f.id)}
              >
                <span className="min-w-0 break-words">
                  <b>{f.name}</b>
                  <small>
                    {f.count} {t("pages.agents.detail.boundSteps")} {f.steps ? `· ${f.steps}` : ""}
                  </small>
                </span>
              </Button>
            ))
          ) : (
            <p
              className={
                "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
              }
            >
              {t("pages.agents.detail.notUsedByAWorkflowYet")}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-border px-[14px] py-[9px] font-mono text-[9px] text-muted-foreground">
            <span>{t("pages.agents.detail.editHereFutureStepsFollow")}</span>
            <Button
              variant="workspaceText"
              className="text-[9px]!"
              onClick={() => setShowAll(!showAll)}
            >
              {t(showAll ? "pages.agents.detail.showLess" : "pages.agents.detail.viewAll")}
            </Button>
          </div>
        </Panel>
        <AgentRuns agentId={a.id} />
        <Panel title={t("pages.agents.detail.version")} meta={"v" + a.version}>
          <p
            className={
              "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
            }
          >
            {t("pages.agents.detail.editingBumpsTheVersionRunsAlreadyStartedKeepThe")}
          </p>
        </Panel>
      </SideColumn>
      {editing && (
        <SkillEditorDialog
          key={editing.id}
          skill={editing}
          pending={pending}
          error={error}
          onClose={() => setEditing(null)}
          onSave={(skill) => {
            void saveSkills(
              a.skills.some((current) => current.id === skill.id)
                ? a.skills.map((current) => (current.id === skill.id ? skill : current))
                : [...a.skills, skill],
            );
          }}
        />
      )}
      {removing && (
        <RemoveSkillDialog
          skill={removing}
          agentName={a.name}
          pending={pending}
          error={error}
          references={used.filter((flow) => flow.skillIds?.includes(removing.id)).length}
          onClose={() => setRemoving(null)}
          onRemove={() => {
            void saveSkills(a.skills.filter((skill) => skill.id !== removing.id));
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </WorkspaceColumns>
  );
}
export default function Page() {
  const { selectedAgent, store, id, nav, update } = useWorkspace();
  return (
    <AgentDetail
      agent={selectedAgent}
      used={store.flows
        .filter((f) => agentReferences(f, id || "").length > 0)
        .map((f) => ({
          id: f.id,
          name: f.name,
          count: agentReferences(f, id || "").length,
          skillIds: f.steps
            .filter((step) => step.agentId === id && typeof step.config.skillId === "string")
            .map((step) => step.config.skillId as string),
          steps: f.steps
            .flatMap((step, index) =>
              step.agentId === id ? [`${String(index + 1).padStart(2, "0")} ${step.name}`] : [],
            )
            .join(", "),
        }))}
      agents={store.agents}
      librarySkills={store.skills || []}
      onImportLibrary={(skills) => update({ skills: [...(store.skills || []), ...skills] })}
      onChange={(agent) =>
        update({
          agents: store.agents.map((current) => (current.id === agent.id ? agent : current)),
        })
      }
      onFlow={(id) => nav("workflows/" + id)}
    />
  );
}
