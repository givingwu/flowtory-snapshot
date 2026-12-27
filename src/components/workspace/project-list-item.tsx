import {
  Archive,
  ArchiveRestore,
  Check,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  X,
} from "lucide-react";
import { ContextMenu } from "radix-ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  compactMenuSeparatorClass,
  compactMenuTriggerClass,
  compactMenuItemClass as itemClass,
  compactMenuClass as menuClass,
} from "@/components/workspace/compact-menu";
import type { Project } from "@/lib/workflow-model";

/** The row menu and native right-click menu share the same actions and compact styling. */
export function ProjectListItem({
  project,
  active,
  updated,
  onOpen,
  onStart,
  onSave,
  onRemove,
  onReveal,
  onError,
}: {
  project: Project;
  active: boolean;
  updated: boolean;
  onOpen: () => void;
  onStart: () => void;
  onSave: (project: Project) => Promise<boolean>;
  onRemove: () => void;
  onReveal: () => Promise<void>;
  onError: (error: string) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  async function save(value: Project) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      return await onSave(value);
    } catch (error) {
      onError((error as Error).message);
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  const actions = [
    {
      key: project.pinned ? "unpinProject" : "pinProject",
      icon: project.pinned ? PinOff : Pin,
      run: () => void save({ ...project, pinned: !project.pinned }),
    },
    {
      key: "editProject",
      icon: Pencil,
      run: () => {
        setName(project.name);
        setEditing(true);
      },
    },
    {
      key: "revealProject",
      icon: FolderOpen,
      disabled: project.source.kind !== "local",
      run: () => void onReveal().catch((error: Error) => onError(error.message)),
    },
    {
      key: project.archived ? "restoreProject" : "archiveProject",
      icon: project.archived ? ArchiveRestore : Archive,
      run: () => void save({ ...project, archived: !project.archived }),
    },
    { key: "removeProject", icon: X, run: onRemove },
  ];
  function items(context: boolean) {
    const Item = context ? ContextMenu.Item : DropdownMenuItem;
    const Separator = context ? ContextMenu.Separator : DropdownMenuSeparator;
    return actions.map((action, index) => (
      <span key={action.key} className="contents">
        {(index === 1 || index === 3) && <Separator className={compactMenuSeparatorClass} />}
        <Item
          className={itemClass + (index === 4 ? " text-destructive-foreground" : "")}
          disabled={saving || action.disabled}
          onSelect={action.run}
        >
          <action.icon />
          {t(`app.shell.${action.key}`)}
        </Item>
      </span>
    ));
  }
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          data-project-id={project.id}
          data-active={active}
          data-archived={!!project.archived}
          className="group/workspace-project-link group/project flex h-[28px] items-center gap-1 pl-3 hover:bg-secondary data-[active=true]:bg-secondary"
        >
          {editing ? (
            <form
              className="flex min-w-0 flex-1 items-center gap-1"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!name.trim()) return;
                if (await save({ ...project, name: name.trim() })) setEditing(false);
              }}
            >
              <span className="size-[5px] shrink-0" />
              <Input
                autoFocus
                onFocus={(event) => event.currentTarget.select()}
                aria-label={t("app.shell.projectName")}
                value={name}
                disabled={saving}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setEditing(false);
                  }
                }}
                className="h-[23px] min-h-0 min-w-0 px-1 font-mono text-[11.5px]"
              />
              <Button
                type="submit"
                variant="ghost"
                className="size-5 [border:0] [background:transparent] min-h-0 p-0"
                disabled={saving || !name.trim()}
                aria-label={t("app.shell.saveProjectName")}
              >
                <Check size={12} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="size-5 [border:0] [background:transparent] min-h-0 p-0"
                disabled={saving}
                onClick={() => setEditing(false)}
                aria-label={t("app.shell.cancelProjectRename")}
              >
                <X size={12} />
              </Button>
            </form>
          ) : (
            <>
              <Button
                variant="ghost"
                className="[border:0] [background:transparent] h-[28px] min-h-0 min-w-0 flex-1 justify-start gap-2 rounded-none p-0 font-mono text-[11.5px] font-normal text-subtle-foreground"
                aria-label={project.name}
                aria-current={active ? "page" : undefined}
                title={project.archived ? t("app.shell.archivedProject") : project.name}
                onClick={onOpen}
              >
                <span
                  data-project-updated={updated}
                  role="img"
                  aria-label={t("app.shell.projectUpdated")}
                  aria-hidden={!updated}
                  className={"size-[5px] shrink-0 rounded-full " + (updated ? "bg-success" : "")}
                />
                <span
                  className={
                    "min-w-0 flex-1 truncate text-left " +
                    (project.archived ? "text-muted-foreground" : "")
                  }
                >
                  {project.name}
                </span>
              </Button>
              <div className="flex items-center opacity-0 transition-opacity group-hover/project:opacity-100 group-focus-within/project:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      className={compactMenuTriggerClass}
                      aria-label={t("app.shell.projectActions", { name: project.name })}
                    >
                      <MoreHorizontal className="size-3" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="right"
                    align="start"
                    className={menuClass}
                    onCloseAutoFocus={(event) => {
                      if (editing) event.preventDefault();
                    }}
                  >
                    {items(false)}
                  </DropdownMenuContent>
                </DropdownMenu>
                {!project.archived && (
                  <Button
                    variant="ghost"
                    className={compactMenuTriggerClass}
                    aria-label={t("app.shell.newRunIn") + project.name}
                    onClick={onStart}
                  >
                    <Plus className="size-[11px]" />
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className={menuClass}
          onCloseAutoFocus={(event) => {
            if (editing) event.preventDefault();
          }}
        >
          {items(true)}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
