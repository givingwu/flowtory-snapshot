import { Folder, Pencil, RotateCcw, Trash2 } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { SkillExecutionEditor } from "@/components/workspace/capabilities";
import type { Agent } from "@/lib/workflow-model";

type Skill = Agent["skills"][number];
/** Edits are copies of the stored declaration; Escape and Cancel discard only this draft. */
export function SkillEditorDialog({
  skill,
  pending,
  error,
  onClose,
  onSave,
}: {
  skill: Skill;
  pending: boolean;
  error: string;
  onClose: () => void;
  onSave: (skill: Skill) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => structuredClone(skill));
  const instructions = !draft.execution || draft.execution.kind === "instructions";
  const text = draft.execution?.kind === "instructions" ? draft.execution.text : draft.description;
  function submit() {
    if (!draft.name.trim() || (instructions && !text.trim()) || pending) return;
    onSave(
      instructions
        ? {
            ...draft,
            description: text.split(/\r?\n\s*\r?\n/)[0],
            execution: { kind: "instructions", text },
          }
        : draft,
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[560px] max-w-[calc(100vw-32px)]! max-h-[85dvh] overflow-y-auto gap-[14px] rounded-[14px] border-input bg-secondary shadow-[0_18px_52px_var(--shadow)] p-[22px]"
        data-testid="skill-edit-dialog"
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            event.target instanceof HTMLInputElement
          ) {
            event.preventDefault();
            submit();
          }
        }}
      >
        <DialogHeader className="flex-row items-center gap-3 text-left">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-accent-tint text-accent-label">
            <Pencil size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[19px] leading-[23px]">
              {t("pages.agents.detail.skillEditor")}
            </DialogTitle>
            <DialogDescription className="mt-[3px] text-[11.5px] leading-[1.45]">
              {t("pages.agents.skills.editSubtitle")}
            </DialogDescription>
          </div>
          <Button
            variant="outline"
            disabled={pending}
            onClick={onClose}
            className="h-[17px] rounded-[4px] border-border bg-secondary px-[5px] font-mono text-[8.5px]"
          >
            esc
          </Button>
        </DialogHeader>
        <label className="m-0! text-[9px] text-muted-foreground">
          {t("pages.agents.skills.skillName")}
          <Input
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="mt-[7px] h-[38px] font-mono text-[12.5px] md:text-[12.5px]"
          />
        </label>
        {instructions ? (
          <label className="m-0! text-[9px] text-muted-foreground">
            {t("modules.skills.editor.instructions")}
            <Textarea
              aria-label={t("modules.skills.editor.instructions")}
              value={text}
              onChange={(e) =>
                setDraft({ ...draft, execution: { kind: "instructions", text: e.target.value } })
              }
              className="mt-[7px] min-h-[96px] bg-card p-3 font-mono text-[10px] leading-[1.55] md:text-[10px]"
            />
            <span className="mt-1 block text-[9px]">{t("pages.agents.skills.markdownHint")}</span>
          </label>
        ) : (
          <SkillExecutionEditor skill={draft} onChange={setDraft} />
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-[11px] py-[9px] text-[9px] text-muted-foreground">
          <Folder size={12} />
          <span className="min-w-0 flex-1 break-all font-mono">
            {draft.sourcePath || t("pages.agents.skills.declaredHere")}
          </span>
          <span>{t("pages.agents.skills.editsLocal")}</span>
        </div>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-[13px] [&_button]:h-[30px] [&_button]:text-[11px]">
          <span className="min-w-[100px] flex-1 max-[480px]:basis-full text-[8.5px] text-muted-foreground">
            {t("pages.agents.skills.keyboardHint")}
          </span>
          <Button disabled={pending} onClick={onClose}>
            {t("pages.agents.editor.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={pending || !draft.name.trim() || (instructions && !text.trim())}
            onClick={submit}
          >
            {t("pages.agents.detail.saveSkill")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Explain actual snapshot semantics before detaching a skill from future contracts. */
export function RemoveSkillDialog({
  skill,
  agentName,
  references,
  pending,
  error,
  onClose,
  onRemove,
}: {
  skill: Skill;
  agentName: string;
  references: number;
  pending: boolean;
  error: string;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[400px] max-w-[calc(100vw-32px)]! max-h-[85dvh] overflow-y-auto gap-[14px] rounded-[14px] border-input bg-secondary shadow-[0_18px_52px_var(--shadow)] p-5"
        data-testid="skill-remove-dialog"
      >
        <DialogHeader className="flex-row items-center gap-[11px] text-left">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-fail-tint text-destructive">
            <Trash2 size={16} />
          </span>
          <div className="min-w-0">
            <DialogTitle className="break-words text-[16px]">
              {t("pages.agents.skills.removeTitle", { name: skill.name })}
            </DialogTitle>
            <DialogDescription className="mt-1 text-[10px]">
              {skill.sourcePath
                ? t("pages.agents.skills.importedSkill")
                : t("pages.agents.skills.declaredHere")}
            </DialogDescription>
          </div>
        </DialogHeader>
        <p className="text-[11.5px] leading-[1.6] text-muted-foreground">
          {t("pages.agents.skills.removeDescription", { name: agentName })}
        </p>
        <div className="grid gap-[7px] rounded-lg border border-border bg-card px-3 py-[11px] text-[10px] text-muted-foreground">
          <p className="flex gap-2">
            <Folder size={12} className="shrink-0" />
            {t("pages.agents.skills.diskUnchanged")}
          </p>
          <p>{t("pages.agents.skills.references", { count: references })}</p>
          <p className="flex gap-2">
            <RotateCcw size={12} className="shrink-0" />
            {t("pages.agents.skills.reimport")}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-0.5 [&_button]:h-[34px] [&_button]:text-[11.5px]">
          <Button disabled={pending} onClick={onClose}>
            {t("pages.agents.skills.keep")}
          </Button>
          <Button variant="workspaceDanger" disabled={pending} onClick={onRemove}>
            {t("pages.agents.skills.remove")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
