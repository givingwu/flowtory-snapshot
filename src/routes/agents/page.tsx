import {
  Bot,
  Brain,
  ChevronRight,
  FileText,
  Pencil,
  Plus,
  Search,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AgentSkillLibrary } from "@/components/workspace/agent-skill-library";
import { PageHeading, WorkspaceTable } from "@/components/workspace/page";
import { RemoveAgentDialog } from "@/components/workspace/remove-agent-dialog";
import { Empty, Panel, Pill } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { agentReferences } from "@/lib/agent-usage";
import type { Agent, Flow } from "@/lib/workflow-model";
export function AgentList({
  agents,
  librarySkills = [],
  onSelect,
  onNew,
  flows = [],
}: {
  agents: Agent[];
  librarySkills?: Agent["skills"];
  flows?: Flow[];
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation();

  const [removing, setRemoving] = useState<Agent | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false);
  const visible = agents.filter(
    (a) =>
      (archived || !a.archived) &&
      `${a.name} ${a.purpose} ${a.tools.join(" ")}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading>
        <h1>{t("pages.agents.list.agents")}</h1>
        <p>{t("pages.agents.list.eachAgentIsAContractWhatItReadsWhich")}</p>
      </PageHeading>

      <Panel
        className="overflow-hidden rounded-[10px] [&_>_[class~='group/workspace-panel-head']]:min-h-[50px] [&_>_[class~='group/workspace-panel-head']]:border-b [&_>_[class~='group/workspace-panel-head']]:border-border [&_>_[class~='group/workspace-panel-head']]:px-[16px] [&_>_[class~='group/workspace-panel-head']_h2]:text-[13.5px] [&_>_[class~='group/workspace-panel-head']_>_span]:text-[10.5px]"
        action={
          <div className="flex items-center gap-[8px]">
            <Button
              className="h-auto min-h-0 rounded-[6px] px-[9px] py-[5px] text-[11.5px]"
              aria-expanded={filterOpen}
              aria-controls="agent-table-filters"
              onClick={() => setFilterOpen(!filterOpen)}
            >
              {t("pages.agents.list.filter")}
            </Button>
            <AgentSkillLibrary agents={agents} workspaceSkills={librarySkills} compact />
          </div>
        }
        title={t("pages.agents.list.agents")}
        meta={t("pages.agents.list.valueAgentsExplicitCapabilityContracts", {
          value0: visible.length,
        })}
      >
        {filterOpen && (
          <div
            id="agent-table-filters"
            className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 [&_input:not([type=checkbox])]:mt-0 [&_input:not([type=checkbox])]:w-[180px]"
          >
            <Input
              aria-label={t("pages.agents.list.filterAgents")}
              placeholder={t("pages.agents.list.filterAgentsPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0]">
              <Input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />
              {t("pages.agents.list.showArchived")}
            </label>
          </div>
        )}
        <section
          aria-label={t("pages.agents.list.tableLabel")}
          className="group/workspace-table-scroll overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
        >
          <WorkspaceTable className="min-w-[1000px] table-fixed [&_th]:h-[32px] [&_th]:font-sans [&_th]:tracking-normal [&_thead]:bg-secondary [&_td]:h-[62px] [&_td]:py-0 [&_td]:font-sans [&_td]:text-[10.5px] [&_td]:whitespace-normal [&_td]:break-words">
            <colgroup>
              {Object.entries({
                agent: 420,
                tools: 160,
                writes: 80,
                boundary: 170,
                skills: 80,
                used: 100,
                open: 70,
              }).map(([column, width]) => (
                <col key={column} style={{ width: `${width / 11.8}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {["agent", "tools", "writes", "boundary", "skills", "usedIn", ""].map((x) => (
                  <th key={x}>{x ? t(`pages.agents.list.columns.${x}`) : ""}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Button
                      className={
                        "group/workspace-row-link flex h-auto min-h-[31px] items-center gap-[10px] border-0 bg-transparent p-0 text-left text-[13px] leading-[16px] hover:bg-transparent [&_>_svg]:size-[14px] [&_>_svg]:shrink-0 [&_>_svg]:text-muted-foreground [&_b]:flex [&_b]:items-center [&_b]:gap-[7px] [&_b]:text-[12.5px] [&_b]:font-normal [&_b]:leading-[16px] [&_small]:mt-[3px] [&_small]:block [&_small]:max-w-[360px] [&_small]:whitespace-normal [&_small]:text-[10.5px] [&_small]:leading-[13px] [&_small]:text-muted-foreground"
                      }
                      onClick={() => onSelect(a.id)}
                    >
                      {(() => {
                        const Icon =
                          (
                            {
                              locator: Search,
                              planner: Brain,
                              implementer: Pencil,
                              verifier: Terminal,
                              summarizer: FileText,
                            } as Record<string, typeof Bot>
                          )[a.id] || Bot;
                        return <Icon size={14} />;
                      })()}
                      <span>
                        <b>
                          {a.name}
                          {a.archived && <Pill>{t("pages.agents.list.archived")}</Pill>}
                        </b>
                        <small>{a.purpose}</small>
                      </span>
                    </Button>
                  </td>
                  <td
                    className={
                      "group/workspace-micro text-[10.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    {a.tools.join(" · ") || t("pages.agents.list.noTools")}
                  </td>
                  <td
                    className={
                      "group/workspace-micro text-[10.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    <span className={a.writes !== "none" ? "text-success-foreground" : undefined}>
                      {a.writes === "none" ? "—" : a.writes}
                    </span>
                  </td>
                  <td
                    className={
                      "group/workspace-micro text-[10.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    {a.context}
                  </td>
                  <td
                    className={
                      "group/workspace-micro text-[10.5px] font-normal leading-[13px] text-muted-foreground"
                    }
                  >
                    <span className="inline-flex items-center gap-[5px]">
                      <Sparkles size={11} aria-hidden="true" />
                      {a.skills.length}
                    </span>
                  </td>
                  <td className="text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      {flows.filter((flow) => agentReferences(flow, a.id).length > 0).length}
                      <small className="text-[9px]">{t("pages.agents.list.workflows")}</small>
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="workspaceIcon"
                        className="text-destructive-foreground"
                        aria-label={t("pages.agents.remove.row", { name: a.name })}
                        onClick={() => setRemoving(a)}
                      >
                        <Trash2 size={12} />
                      </Button>
                      <Button
                        variant="workspaceIcon"
                        aria-label={t("pages.agents.list.openAgent") + a.name}
                        onClick={() => onSelect(a.id)}
                      >
                        <ChevronRight size={14} />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </WorkspaceTable>
        </section>
        <p className="hidden border-t border-border px-4 py-2 text-[10px] text-muted-foreground max-[760px]:block">
          {t("pages.agents.list.scrollHint")}
        </p>
        {!visible.length && (
          <Empty
            title={t("pages.agents.list.noAgentsFound")}
            description={t("pages.agents.list.anAgentNamesABoundedRoleForAWorkflow")}
            action={
              <Button onClick={onNew}>
                <Plus size={13} />
                {t("pages.agents.list.newAgent")}
              </Button>
            }
          />
        )}
      </Panel>
      <aside
        data-testid="agent-boundary-note"
        className="mt-[18px] flex items-start gap-[10px] rounded-[10px] border border-border bg-card px-[14px] py-[12px]"
      >
        <Shield size={15} aria-hidden="true" className="shrink-0 text-primary" />
        <div className="min-w-0 space-y-[4px]">
          <h2 className="text-[11.5px] font-semibold leading-[15px]">
            {t("pages.agents.list.twoLimitsBothExplicit")}
          </h2>
          <p className="text-[10.5px] leading-[1.55] text-muted-foreground">
            {t("pages.agents.list.aStepCanNeverExceedItsAgentSContract")}
          </p>
        </div>
      </aside>
      {removing && <RemoveAgentDialog agent={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
export default function Page() {
  const { store, nav, newAgent } = useWorkspace();
  return (
    <AgentList
      flows={store.flows}
      agents={store.agents}
      librarySkills={store.skills}
      onSelect={(id) => nav("agents/" + id)}
      onNew={newAgent}
    />
  );
}
