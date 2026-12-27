import {
  AlertTriangle,
  Check,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Loader2,
  Pencil,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/api";
import type { Project } from "@/lib/workflow-model";
import { FolderPicker } from "@/routes/projects/_components/folder-picker";
import { type ProjectFolder, ProjectFolderInfo } from "@/shared/project-options.mts";

export function NewProject({
  project,
  projects,
  onSave,
  onClose,
  onOpenExisting,
  onRemote,
}: {
  project: Project;
  projects: Project[];
  onSave: (project: Project) => Promise<boolean>;
  onClose: () => void;
  onOpenExisting: (id: string) => void;
  onRemote: () => void;
}) {
  const { t } = useTranslation();
  const copy = (key: string, options?: Record<string, unknown>) =>
    t("pages.projects.add." + key, options || {});
  const [folder, setFolder] = useState<ProjectFolder | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [dirtyPolicy, setDirtyPolicy] = useState<"refuse" | "exclude">("refuse");
  const nameRef = useRef<HTMLInputElement>(null),
    browseRef = useRef<HTMLButtonElement>(null),
    primaryRef = useRef<HTMLButtonElement>(null);
  const request = useRef<{ sequence: number; controller?: AbortController }>({ sequence: 0 });
  useEffect(
    () => () => {
      request.current.sequence++;
      request.current.controller?.abort();
    },
    [],
  );
  useEffect(() => {
    if (folder && !folder.existingProject) {
      nameRef.current?.focus();
      nameRef.current?.select();
    } else if (folder?.existingProject) primaryRef.current?.focus();
  }, [folder]);
  const recent = [
    ...new Set(
      projects
        .filter((p) => p.source.kind === "local")
        .map((p) => (p.source.kind === "local" ? p.source.localPath : "")),
    ),
  ]
    .reverse()
    .slice(0, 3);
  async function read(path: string) {
    const sequence = ++request.current.sequence;
    request.current.controller?.abort();
    const controller = new AbortController();
    request.current.controller = controller;
    setBusy(true);
    setError("");
    setFolder(null);
    try {
      const info = ProjectFolderInfo.parse(
        await api("/api/folders/check", { path }, controller.signal),
      );
      if (sequence !== request.current.sequence) return;
      setFolder(info);
      setName(info.name);
    } catch (cause) {
      if (sequence === request.current.sequence) setError((cause as Error).message);
    } finally {
      if (sequence === request.current.sequence) setBusy(false);
    }
  }
  async function save() {
    if (!folder || busy || saving) return;
    if (folder.existingProject) {
      onOpenExisting(folder.existingProject.id);
      return;
    }
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      if (
        !(await onSave({
          ...project,
          name: name.trim(),
          source: { kind: "local", localPath: folder.path },
          runDefaults: { dirtyPolicy },
        }))
      )
        setError(copy("saveFailed"));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }
  function drop(event: React.DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0] as (File & { path?: string }) | undefined;
    let path =
      file?.path ||
      event.dataTransfer
        .getData("text/uri-list")
        .split("\n")
        .find((line) => line && !line.startsWith("#")) ||
      event.dataTransfer.getData("text/plain").trim();
    if (path.startsWith("file://")) {
      try {
        const url = new URL(path);
        if (url.hostname && url.hostname !== "localhost") throw Error();
        path = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, "$1");
      } catch {
        setError(copy("dropUnavailable"));
        return;
      }
    }
    if (!/^(\/|[A-Za-z]:[\\/])/.test(path)) {
      setError(copy("dropUnavailable"));
      return;
    }
    void read(path);
  }
  const duplicate = folder?.existingProject;
  const pickerTrigger = folder ? (
    <Button
      ref={browseRef}
      type="button"
      variant="outline"
      className="h-6 gap-[5px] rounded-md bg-secondary px-2 text-[9.5px]"
      aria-label={copy("change")}
    >
      <Pencil size={10} />
      {copy("change")}
    </Button>
  ) : (
    <Button
      ref={browseRef}
      type="button"
      variant="outline"
      aria-label={t("pages.projects.picker.choose")}
      disabled={busy}
      className={
        "flex h-[76px] w-full justify-between gap-3 rounded-[10px] border-dashed bg-card p-4 text-left hover:bg-accent-tint-soft " +
        (dragging ? "border-accent-text bg-accent-tint" : "")
      }
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <span className="flex min-w-0 items-center gap-3">
        {busy ? (
          <Loader2 size={19} className="animate-spin" />
        ) : (
          <FolderOpen size={19} className="text-subtle-foreground" />
        )}
        <span className="grid gap-[3px]">
          <span className="text-[13px] font-medium">{busy ? copy("reading") : copy("drop")}</span>
          <span className="text-[9.5px] font-normal text-muted-foreground">{copy("browse")}</span>
        </span>
      </span>
      <kbd className="rounded-[5px] border bg-secondary px-1.5 py-[3px] text-[9px] text-muted-foreground">
        ⌘O
      </kbd>
    </Button>
  );
  return (
    <form
      className="grid gap-[14px] p-[22px]"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
          event.preventDefault();
          browseRef.current?.click();
        }
      }}
    >
      <header className="flex items-center gap-3">
        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-accent-tint text-accent-text">
          <FolderPlus size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] font-semibold leading-tight">{copy("title")}</h2>
          <p className="mt-[3px] text-[11.5px] leading-snug text-subtle-foreground">
            {copy(folder ? "subtitle" : "emptySubtitle")}
          </p>
        </div>
        <Button
          type="button"
          aria-label={t("common.dialog.closeDialog")}
          className="h-[17px] rounded border bg-card px-[5px] text-[8.5px] text-muted-foreground"
          onClick={onClose}
        >
          esc
        </Button>
      </header>
      <section className="space-y-[7px]" aria-label={t("app.remote.source")}>
        <h3 className="font-mono text-[8.5px] text-muted-foreground">{t("app.remote.source")}</h3>
        <div className="flex h-[34px] gap-[3px] rounded-[8px] border border-input bg-card p-[3px]">
          <Button
            type="button"
            aria-pressed="true"
            className="h-auto flex-1 bg-secondary text-[11px]"
          >
            {t("app.remote.local")}
          </Button>
          <Button
            type="button"
            className="h-auto flex-1 border-0 bg-transparent text-[11px] text-muted-foreground"
            onClick={onRemote}
          >
            {t("app.remote.git")}
          </Button>
        </div>
      </section>
      <section className="grid gap-[7px]" aria-label={copy("folder")}>
        <div className="flex items-center justify-between">
          <span className="text-[8.5px] text-muted-foreground">{copy("folder")}</span>
        </div>
        {folder ? (
          <div className="overflow-hidden rounded-[10px] border border-input bg-card">
            <div className="flex items-center gap-[10px] px-3 py-[10px]">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-secondary text-subtle-foreground">
                <FolderOpen size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium">{folder.name}</p>
                <p
                  className="mt-0.5 truncate font-mono text-[9.5px] text-muted-foreground"
                  title={folder.path}
                >
                  {folder.displayPath}
                </p>
              </div>
              <FolderPicker
                value={folder.path}
                onSelect={(path) => void read(path)}
                trigger={pickerTrigger}
              />
            </div>
            {duplicate ? (
              <div
                role="alert"
                className="border-t border-destructive/20 bg-fail-tint px-3 py-2 text-[10px] text-destructive"
              >
                <p className="flex items-center gap-2">
                  <AlertTriangle size={12} />
                  {copy("duplicate", { name: duplicate.name })}
                </p>
                <p className="mt-1 pl-5 text-[9px]">{copy("duplicateHint")}</p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-[14px] gap-y-1 border-t px-3 py-[7px] text-[9.5px] text-muted-foreground">
                {folder.gitRoot ? (
                  <>
                    <span className="flex items-center gap-[5px]">
                      <GitBranch size={11} />
                      {folder.branch || copy("noCommit")}
                    </span>
                    <span className="flex items-center gap-[5px]">
                      <Check size={11} />
                      {copy(folder.dirty ? "dirty" : "clean")}
                    </span>
                    <span className="ml-auto flex items-center gap-[5px] rounded-[5px] bg-accent-tint px-[7px] py-1 text-[8.5px] text-accent-text">
                      <Check size={10} />
                      {copy("target")}
                    </span>
                  </>
                ) : (
                  <span>{copy("contextOnly")}</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <FolderPicker value="" onSelect={(path) => void read(path)} trigger={pickerTrigger} />
        )}
        {!folder && recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-[7px]">
            <span className="text-[8.5px] text-muted-foreground">{copy("recent")}</span>
            {recent.map((path) => (
              <Button
                type="button"
                key={path}
                disabled={busy}
                onClick={() => void read(path)}
                className="h-6 max-w-[215px] gap-1.5 rounded-md border bg-card px-2 text-[9.5px] text-subtle-foreground"
                title={path}
              >
                <Folder size={11} />
                <span className="truncate font-mono">
                  {path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~")}
                </span>
              </Button>
            ))}
          </div>
        )}
      </section>
      {folder && !duplicate && (
        <>
          <label className="grid gap-[7px]">
            <span className="flex justify-between text-[8.5px] text-muted-foreground">
              <span>{copy("name")}</span>
              <span>{copy("fromFolder")}</span>
            </span>
            <Input
              ref={nameRef}
              aria-label={t("pages.projects.editor.projectName")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-[38px] rounded-lg bg-secondary px-3 text-[12.5px]"
            />
          </label>
          <details className="rounded-lg border bg-card text-[11px]">
            <summary className="flex h-9 cursor-pointer list-none items-center gap-2 px-3">
              <SlidersHorizontal size={13} className="text-muted-foreground" />
              <span>{copy("defaults")}</span>
              <span className="ml-auto text-[9px] text-muted-foreground">
                {copy(dirtyPolicy === "refuse" ? "defaultRefuse" : "defaultExclude")}
              </span>
              <ChevronRight size={12} />
            </summary>
            <label className="grid gap-2 border-t p-3 text-[10px]">
              {copy("dirtyPolicy")}
              <NativeSelect
                value={dirtyPolicy}
                onChange={(event) => setDirtyPolicy(event.target.value as "refuse" | "exclude")}
              >
                <option value="refuse">{copy("refuse")}</option>
                <option value="exclude">{copy("exclude")}</option>
              </NativeSelect>
            </label>
          </details>
        </>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-destructive">
          {error}
        </p>
      )}
      <footer className="flex items-center gap-3 border-t pt-[13px]">
        <p className="min-w-0 flex-1 text-[8.5px] text-muted-foreground">
          {copy(duplicate ? "nothingCreated" : folder ? "keyboardHint" : "readHint")}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-[30px] rounded-[7px] bg-card px-[13px] text-[11px]"
            onClick={onClose}
          >
            {copy("cancel")}
          </Button>
          <Button
            type="submit"
            ref={primaryRef}
            className="h-[30px] gap-1.5 rounded-[7px] px-[14px] text-[11px] font-semibold"
            variant="default"
            disabled={!folder || busy || saving || (!duplicate && !name.trim())}
          >
            {saving ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              !duplicate && <Plus size={12} />
            )}{" "}
            {duplicate ? copy("openExisting", { name: duplicate.name }) : copy("add")}
          </Button>
        </div>
      </footer>
    </form>
  );
}
