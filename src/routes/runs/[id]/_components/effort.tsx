import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DefinitionList } from "@/components/workspace/page";
import { Modal, Panel } from "@/components/workspace/ui";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { api } from "@/lib/api";
import type { RunDetail } from "@/types";
export function EffortPanel({ detail }: { detail?: RunDetail | null }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  return (
    <Panel title={t("pages.runs.effort.title")} meta={t("pages.runs.effort.declared")}>
      <DefinitionList>
        <dt>{t("pages.runs.effort.minutes")}</dt>
        <dd>{detail?.record.humanMinutes ?? t("pages.runs.effort.unknown")}</dd>
        <dt>{t("pages.runs.effort.interventions")}</dt>
        <dd>
          {detail?.approvals.filter((a) => a.status === "approved" || a.status === "rejected")
            .length || 0}
        </dd>
        <dt>{t("pages.runs.effort.source")}</dt>
        <dd>{detail?.annotations?.declaredBy || "—"}</dd>
      </DefinitionList>
      {detail?.record.endedAt && (
        <Button className="group/workspace-full w-full" onClick={() => setEditing(true)}>
          {t("pages.runs.effort.record")}
        </Button>
      )}
      {editing && detail && (
        <Modal title={t("pages.runs.effort.record")} onClose={() => setEditing(false)}>
          <EffortForm detail={detail} onSaved={() => setEditing(false)} />
        </Modal>
      )}
    </Panel>
  );
}
function EffortForm({ detail, onSaved }: { detail: RunDetail; onSaved: () => void }) {
  const { t } = useTranslation(),
    { store } = useWorkspace(),
    client = useQueryClient(),
    origin = detail.workflow.studioSnapshot?.workflow.provenance;
  const previous = detail.annotations?.reuse;
  const [minutes, setMinutes] = useState(detail.record.humanMinutes?.toString() || ""),
    [reuse, setReuse] = useState(!!previous),
    [team, setTeam] = useState(previous?.teamId || ""),
    [external, setExternal] = useState(previous?.externalTeam || false),
    [assistance, setAssistance] = useState<"none" | "used" | "unknown">(
      previous?.authorAssistance || "unknown",
    );
  const save = useMutation({
    mutationFn: () =>
      api("/api/v1/runs/" + detail.record.id + "/annotations", {
        expectedRevision: detail.revision,
        humanMinutes: minutes === "" ? null : Number(minutes),
        reuse: reuse
          ? { teamId: team, externalTeam: external, authorAssistance: assistance }
          : null,
        actor: store.profile.name,
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["studio", "run", detail.record.id] });
      await client.invalidateQueries({ queryKey: ["studio", "runs"] });
      onSaved();
    },
  });
  return (
    <div className="group/workspace-modal-content p-[20px_24px_24px] [&_>_p]:text-[11px] [&_>_p]:text-subtle-foreground [&_>_p]:leading-[1.85] [&_>_p]:mb-[17px] [&_label:first-child]:mt-[0] [&_>_[class~='group/workspace-panel']]:m-[17px_0] [&_[class~='group/workspace-form']]:p-[0] max-[760px]:p-[18px] max-[760px]:[&_>_p]:text-[11px]">
      <p>{t("pages.runs.effort.scope")}</p>
      <label>
        {t("pages.runs.effort.minutes")}
        <Input
          type="number"
          min={0}
          step={0.1}
          value={minutes}
          placeholder={t("pages.runs.effort.unknown")}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </label>
      {origin ? (
        <>
          <p>
            {origin.sourceWorkflowId} · v{origin.sourceRevision} · {origin.copyId}
          </p>
          <label className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0]">
            <Input type="checkbox" checked={reuse} onChange={(e) => setReuse(e.target.checked)} />
            {t("pages.runs.effort.reuse")}
          </label>
          {reuse && (
            <>
              <label>
                {t("pages.runs.effort.team")}
                <Input value={team} onChange={(e) => setTeam(e.target.value)} />
              </label>
              <label className="group/workspace-check flex items-center gap-[8px] text-[10px] font-normal leading-[1.7] [&_input]:w-[13px] [&_input]:h-[13px] [&_input]:[accent-color:var(--accent)] [&_input]:p-[0] [&_input]:m-[0] [&_input]:shrink-0 [&_[data-slot=input]]:min-h-[0]">
                <Input
                  type="checkbox"
                  checked={external}
                  onChange={(e) => setExternal(e.target.checked)}
                />
                {t("pages.runs.effort.external")}
              </label>
              <label>
                {t("pages.runs.effort.assistance")}
                <NativeSelect
                  value={assistance}
                  onChange={(e) => setAssistance(e.target.value as "none" | "used" | "unknown")}
                >
                  <option value="unknown">{t("pages.runs.effort.unknown")}</option>
                  <option value="used">{t("pages.runs.effort.helped")}</option>
                  <option value="none">{t("pages.runs.effort.independent")}</option>
                </NativeSelect>
              </label>
            </>
          )}
        </>
      ) : (
        <p
          className={
            "group/workspace-note px-[15px] pt-[7px] pb-[14px] text-[11px] leading-[18px] text-muted-foreground"
          }
        >
          {t("pages.runs.effort.noOrigin")}
        </p>
      )}
      {save.error && (
        <p
          role="alert"
          className="group/workspace-error flex items-center gap-[8px] p-[13px_15px] [border:1px_solid_var(--fail-btn-line)] [background:var(--fail-tint-2)] [color:var(--fail-ink)] rounded-[7px] text-[11px] leading-[1.7] mb-[18px] [overflow-wrap:anywhere] whitespace-pre-wrap [&_>_[class~='group/workspace-icon']]:ml-[auto] [&_>_[class~='group/workspace-icon']]:[color:var(--fail-ink)] [[data-theme=light]_&]:[background:var(--fail-tint-2)] [[data-theme=light]_&]:[color:var(--fail-ink)] [[data-theme=light]_&]:[border-color:var(--fail-btn-line)]"
        >
          {save.error.message}
        </p>
      )}
      <Button
        variant="primary"
        disabled={
          save.isPending ||
          (minutes !== "" && (!Number.isFinite(Number(minutes)) || Number(minutes) < 0)) ||
          (reuse && !team.trim())
        }
        onClick={() => save.mutate()}
      >
        {t("pages.runs.effort.save")}
      </Button>
    </div>
  );
}
