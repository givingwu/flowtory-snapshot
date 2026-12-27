import { Archive, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AgentRuns } from "@/components/workspace/agent-runs";
import { PageHeading, SideColumn, WorkspaceColumns } from "@/components/workspace/page";
import { Panel } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { agentReferences } from "@/lib/agent-usage";

/** Deletion changes future definitions; frozen run inputs remain untouched. */
export default function Page() {
  const { t } = useTranslation();
  const { selectedAgent: agent, store, update, nav } = useWorkspace();
  const [replacement, setReplacement] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const affected = store.flows.filter((flow) => agentReferences(flow, agent.id).length > 0);
  const count = affected.reduce((n, flow) => n + agentReferences(flow, agent.id).length, 0);
  async function save(archive: boolean) {
    setPending(true);
    try {
      const saved = await update(
        archive
          ? { agents: store.agents.map((a) => (a.id === agent.id ? { ...a, archived: true } : a)) }
          : {
              agents: store.agents.filter((a) => a.id !== agent.id),
              flows: store.flows.map((flow) =>
                !affected.includes(flow)
                  ? flow
                  : {
                      ...flow,
                      version: flow.version + 1,
                      steps: flow.steps.map((step) => ({
                        ...step,
                        agentId: step.agentId === agent.id ? replacement || "" : step.agentId,
                        config:
                          step.operation === "parallel-analysis" &&
                          Array.isArray(step.config.branches)
                            ? {
                                ...step.config,
                                branches: step.config.branches.map((branch) =>
                                  branch &&
                                  typeof branch === "object" &&
                                  branch.agentId === agent.id
                                    ? { ...branch, agentId: replacement || "" }
                                    : branch,
                                ),
                              }
                            : step.config,
                      })),
                    },
              ),
            },
      );
      if (saved) nav("agents");
    } finally {
      setPending(false);
    }
  }
  return (
    <WorkspaceColumns>
      <div className="grid content-start gap-4 [&_>section]:mt-0">
        <PageHeading>
          <h1>
            <Trash2 size={18} className="text-destructive" />
            {t("pages.agents.delete.title", { name: agent.name })}
          </h1>
          <p>{t("pages.agents.delete.description")}</p>
        </PageHeading>
        <Panel title={t("app.shell.whatHappens")}>
          <div className="divide-y divide-border text-[11px] [&_>div]:px-4 [&_>div]:py-3 [&_p]:mt-1 [&_p]:text-muted-foreground">
            <div>
              <b>{t("pages.agents.delete.steps", { count })}</b>
              <p>
                {affected
                  .map((flow) => `${flow.name} · ${agentReferences(flow, agent.id).join(", ")}`)
                  .join("; ") || t("pages.agents.delete.noBindings")}
              </p>
            </div>
            <div>
              <b>{t("app.shell.historicalRunsRetainTheOriginalAgentVersion")}</b>
              <p>{t("pages.agents.detail.editingBumpsTheVersionRunsAlreadyStartedKeepThe")}</p>
            </div>
            <div>
              <b>
                {agent.skills.length} {t("app.shell.skillsLeaveWithThisDefinition")}
              </b>
              <p>{t("pages.agents.delete.sourceFilesStay")}</p>
            </div>
          </div>
        </Panel>
        <Panel title={t("app.shell.reassignBoundStepsTo")} meta={t("pages.agents.delete.required")}>
          <div
            className="grid gap-1 p-3"
            role="radiogroup"
            aria-label={t("app.shell.reassignBoundStepsTo")}
          >
            {[
              ...store.agents
                .filter((a) => a.id !== agent.id && !a.archived)
                .map((a) => ({ id: a.id, name: a.name, purpose: a.purpose })),
              {
                id: "",
                name: t("pages.agents.delete.unassigned"),
                purpose: t("pages.agents.delete.blocked"),
              },
            ].map((option) => (
              <label
                key={option.id}
                className={`m-0! flex cursor-pointer items-start gap-3 rounded-md p-3 text-[11px] ${replacement === option.id ? "bg-accent-tint-soft" : ""}`}
              >
                <input
                  type="radio"
                  name="replacement"
                  value={option.id}
                  checked={replacement === option.id}
                  onChange={() => setReplacement(option.id)}
                  className="m-0! mt-1! size-[13px]! min-h-0! w-[13px]! shrink-0! p-0! accent-primary"
                />
                <span className="min-w-0 break-words">
                  {option.name}
                  <small className="mt-1 block text-muted-foreground">{option.purpose}</small>
                </span>
              </label>
            ))}
          </div>
        </Panel>
        <label className="text-[11px]">
          {t("pages.agents.delete.confirm", { name: agent.name })}
          <Input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <Button disabled={pending} onClick={() => nav(`agents/${agent.id}`)}>
            {t("app.shell.cancel")}
          </Button>
          <Button
            variant="workspaceDanger"
            disabled={pending || confirmation !== agent.name || (count > 0 && replacement === null)}
            onClick={() => void save(false)}
          >
            <Trash2 size={13} />
            {t("app.shell.deleteAgent")}
          </Button>
        </div>
      </div>
      <SideColumn>
        <AgentRuns agentId={agent.id} />
        <Panel title={t("pages.agents.delete.safer")}>
          <p className="px-4 pb-3 text-[11px] leading-5 text-muted-foreground">
            {t("pages.agents.delete.archiveDescription")}
          </p>
          <Button
            variant="workspaceText"
            className="m-3"
            disabled={pending}
            onClick={() => void save(true)}
          >
            <Archive size={13} />
            {t("app.shell.archiveInstead")}
          </Button>
        </Panel>
      </SideColumn>
    </WorkspaceColumns>
  );
}
