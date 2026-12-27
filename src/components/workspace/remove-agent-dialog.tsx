import { Archive, Check, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { useWorkspace } from "@/hooks/use-workspace-context";
import { agentReferences } from "@/lib/agent-usage";
import type { Agent } from "@/lib/workflow-model";

/** Bound steps must be reassigned explicitly; removal never rewrites historical run inputs. */
export function RemoveAgentDialog({
  agent,
  onClose,
  controller,
}: {
  agent: Agent;
  onClose: () => void;
  controller?: Pick<WorkspaceContext, "store" | "update" | "nav">;
}) {
  const { t } = useTranslation();
  const outlet = useWorkspace();
  const { store, update, nav } = controller || outlet;
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const references = store.flows.flatMap((flow) =>
    agentReferences(flow, agent.id).map((name) => `${flow.name} · ${name}`),
  );
  async function save(archive: boolean) {
    if (pending || (!archive && (references.length > 0 || confirmation !== agent.name))) return;
    setPending(true);
    try {
      const saved = await update({
        agents: archive
          ? store.agents.map((a) => (a.id === agent.id ? { ...a, archived: true } : a))
          : store.agents.filter((a) => a.id !== agent.id),
      });
      if (saved) {
        onClose();
        nav("agents");
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        data-testid="agent-remove-dialog"
        showCloseButton={false}
        className="w-[484px] max-w-[calc(100vw-32px)]! max-h-[85dvh] gap-[14px] overflow-y-auto rounded-[14px] border-input bg-secondary shadow-[0_18px_52px_var(--shadow)] p-5"
      >
        <DialogHeader className="flex-row items-center gap-[11px] text-left">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-fail-tint text-destructive-foreground">
            <Trash2 size={16} />
          </span>
          <div className="min-w-0">
            <DialogTitle className="break-words text-[16px]">
              {t("pages.agents.remove.title", { name: agent.name })}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-[9.5px]">
              {t("pages.agents.remove.subtitle")}
            </DialogDescription>
          </div>
        </DialogHeader>
        <div className="grid gap-[7px] rounded-lg border border-border bg-card px-3 py-[11px] text-[10.5px] text-subtle-foreground">
          <p className="flex items-start gap-2">
            <TriangleAlert size={12} className="mt-0.5 shrink-0 text-warning-foreground" />
            <span className="min-w-0 break-words">
              {t("pages.agents.remove.references", { count: references.length })}
              {references.length > 0 && ` — ${references.join("; ")}`}
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Check size={12} className="mt-0.5 shrink-0 text-success-foreground" />
            {t("pages.agents.remove.snapshots", { version: agent.version })}
          </p>
          <p className="flex items-start gap-2">
            <Archive size={12} className="mt-0.5 shrink-0" />
            <Button
              variant="workspaceText"
              disabled={pending}
              className="h-auto whitespace-normal text-left text-[10.5px]"
              onClick={() => void save(true)}
            >
              {t("pages.agents.remove.archive")}
            </Button>
          </p>
        </div>
        {references.length > 0 && (
          <Button
            variant="workspaceText"
            disabled={pending}
            className="w-fit whitespace-normal text-left text-[10.5px] text-accent-label"
            onClick={() => {
              onClose();
              nav(`agents/${agent.id}/delete`);
            }}
          >
            {t("pages.agents.remove.reassign")}
          </Button>
        )}
        <label className="m-0! grid min-w-0 gap-[6px] text-[8.5px] text-muted-foreground">
          {t("pages.agents.remove.confirm")}
          <Input
            className="m-0! h-[36px] font-mono text-[11px]"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            autoComplete="off"
          />
          <span>{t("pages.agents.remove.confirmHint")}</span>
        </label>
        {error && (
          <p role="alert" className="text-xs text-destructive-foreground">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-0.5">
          <Button className="h-[34px] text-[11.5px]" disabled={pending} onClick={onClose}>
            {t("pages.agents.editor.cancel")}
          </Button>
          <Button
            variant="workspaceDanger"
            className="h-[34px] text-[11.5px]"
            disabled={pending || references.length > 0 || confirmation !== agent.name}
            onClick={() => void save(false)}
          >
            <Trash2 size={12} />
            {t("pages.agents.remove.action")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
