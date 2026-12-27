import { Copy, FilePlus2, FolderOpen, Upload } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

/** Creating a draft never persists a definition or starts a run. */
export function WorkflowCreate({
  library = false,
  context,
}: {
  library?: boolean;
  context: WorkspaceContext;
}) {
  const { t } = useTranslation();
  const setDialog = useWorkspaceUiStore((state) => state.setDialog);
  const { store, createFlow, fileRef } = context;
  const [source, setSource] = useState(library ? "template" : "blank");
  const templates = store.flows.filter((flow) => !flow.archived);
  const [templateId, setTemplateId] = useState(templates[0]?.id || "");
  const [name, setName] = useState("");
  return (
    <form
      className="grid gap-[14px] p-[22px] text-[12px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && (source === "blank" || templateId))
          createFlow(name, source === "template" ? templateId : undefined);
      }}
    >
      <p className="text-subtle-foreground">{t("pages.workflows.create.subtitle")}</p>
      <fieldset className="grid gap-[7px]">
        <legend className="mb-[7px] font-mono text-[10px] text-muted-foreground">
          {t("pages.workflows.create.startFrom")}
        </legend>
        {(["blank", "template"] as const).map((value) => {
          const Icon = value === "blank" ? FilePlus2 : Copy;
          return (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-[11px] rounded-[7px] border border-border p-[12px] has-[:checked]:border-primary has-[:checked]:bg-accent-tint"
            >
              <Input
                type="radio"
                name="workflow-source"
                value={value}
                checked={source === value}
                onChange={() => setSource(value)}
                className="size-[13px] min-h-0 shrink-0"
              />
              <Icon size={16} className="shrink-0 text-muted-foreground" />
              <span>
                <b className="font-medium">{t(`pages.workflows.create.${value}`)}</b>
                <small className="mt-[3px] block text-[10px] text-muted-foreground">
                  {t(`pages.workflows.create.${value}Note`, { count: templates.length })}
                </small>
              </span>
            </label>
          );
        })}
        <Button
          type="button"
          className="h-auto justify-start p-[12px] text-left"
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={16} />
          <span>
            {t("pages.workflows.list.importFlow")}
            <small className="mt-[3px] block text-[10px] text-muted-foreground">
              {t("pages.workflows.create.importNote")}
            </small>
          </span>
        </Button>
      </fieldset>
      {source === "template" && (
        <label>
          {t("pages.workflows.create.template")}
          <NativeSelect value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            {templates.map((flow) => (
              <option key={flow.id} value={flow.id}>
                {flow.name} · v1.{flow.version}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <label className="font-mono text-[10px] text-muted-foreground">
        {t("pages.workflows.create.name")}
        <Input
          required
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="mt-[7px] h-[38px] font-sans text-foreground"
        />
      </label>
      <p className="flex gap-[8px] rounded-[6px] bg-secondary p-[10px] text-[10px] text-subtle-foreground">
        <FolderOpen size={13} className="shrink-0" />
        {t("pages.workflows.create.pathsNote")}
      </p>
      <div className="flex justify-end gap-[8px] border-t border-border pt-[13px]">
        <Button type="button" onClick={() => setDialog("")}>
          {t("pages.workflows.delete.cancel")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!name.trim() || (source === "template" && !templateId)}
        >
          {t("pages.workflows.create.submit")}
        </Button>
      </div>
    </form>
  );
}
