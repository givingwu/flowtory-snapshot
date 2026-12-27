import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Panel, Pill } from "@/components/workspace/ui";
import { api } from "@/lib/api";
import type { RunsResponse } from "@/types";

/** Read usage from frozen run contracts, never from today's workflow bindings. */
export function AgentRuns({ agentId }: { agentId: string }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const runs = useQuery({
    queryKey: ["studio", "agent-runs", agentId],
    queryFn: ({ signal }) =>
      api<RunsResponse>(`/api/runs?agentId=${encodeURIComponent(agentId)}`, undefined, signal),
    refetchInterval: 5000,
  });
  return (
    <Panel
      title={t("pages.agents.detail.recentRuns")}
      meta={t("pages.agents.detail.thisAgentOnly")}
    >
      {runs.data?.runs
        .slice()
        .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""))
        .slice(0, 3)
        .map((run) => (
          <Button
            key={run.id}
            variant="workspaceText"
            className="flex h-auto w-full justify-between rounded-none border-t border-border px-[14px] py-[8px] text-[10.5px]"
            onClick={() => navigate(`/runs/${run.id}`)}
          >
            <span className="font-mono">
              #{run.id.replace("run-", "").slice(0, 8).toUpperCase()}
            </span>
            <Pill tone={run.outcome || run.status}>
              {run.outcome || runs.data.statuses[run.id] || run.status}
            </Pill>
            {run.startedAt && (
              <time dateTime={run.startedAt} className="font-mono text-[9px] text-muted-foreground">
                {new Date(run.startedAt).toLocaleString(i18n.language, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            )}
          </Button>
        ))}
      {(runs.isPending || runs.isError || !runs.data?.runs.length) && (
        <p
          role={runs.isError ? "alert" : undefined}
          className="px-4 pb-4 text-[11px] text-muted-foreground"
        >
          {t(
            runs.isError
              ? "pages.agents.detail.runsFailed"
              : runs.isPending
                ? "pages.agents.detail.loadingRuns"
                : "pages.agents.detail.noRuns",
          )}
        </p>
      )}
    </Panel>
  );
}
