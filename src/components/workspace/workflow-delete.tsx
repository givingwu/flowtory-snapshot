import { Archive, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

/** Do not dismiss the confirmation until persistence has succeeded. */
export function WorkflowDelete({ context }: { context: WorkspaceContext }) {
  const { t } = useTranslation();
  const { selected, store, update, nav } = context;
  const setDialog = useWorkspaceUiStore((s) => s.setDialog);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  async function remove(archive: boolean) {
    setPending(true);
    try {
      const saved = await update({
        flows: archive
          ? store.flows.map((flow) =>
              flow.id === selected.id ? { ...flow, archived: true } : flow,
            )
          : store.flows.filter((flow) => flow.id !== selected.id),
      });
      if (saved) {
        setDialog("");
        nav("workflows");
      }
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="grid gap-[14px] p-[20px] text-[11px] leading-[18px]">
      <p className="font-mono text-muted-foreground">
        {selected.name} · v1.{selected.version}
      </p>
      <p>{t("pages.workflows.delete.description")}</p>
      <div className="grid gap-[7px] rounded-[7px] border border-border bg-secondary p-[12px] text-[10px] text-subtle-foreground">
        {["snapshots", "copies"].map((key) => (
          <p key={key} className="flex gap-[7px]">
            <ShieldCheck size={13} className="shrink-0 text-success-foreground" />
            {t(`pages.workflows.delete.${key}`)}
          </p>
        ))}
      </div>
      <p className="rounded-[7px] bg-accent-tint p-[10px] text-[10px] text-accent-label">
        {t("pages.workflows.delete.archiveNote")}
      </p>
      <label>
        {t("pages.workflows.delete.confirm", { name: selected.name })}
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="mt-[6px]"
        />
      </label>
      <div className="flex flex-wrap justify-end gap-[8px] border-t border-border pt-[12px]">
        <Button disabled={pending} onClick={() => setDialog("")}>
          {t("pages.workflows.delete.cancel")}
        </Button>
        <Button disabled={pending} onClick={() => void remove(true)}>
          <Archive size={13} />
          {t("pages.workflows.delete.archive")}
        </Button>
        <Button
          variant="workspaceDanger"
          disabled={pending || name !== selected.name}
          onClick={() => void remove(false)}
        >
          <Trash2 size={13} />
          {t("pages.workflows.delete.submit", { version: selected.version })}
        </Button>
      </div>
    </div>
  );
}
