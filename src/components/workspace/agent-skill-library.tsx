import { Download, FolderOpen, FolderSearch, Library, Package, Plus } from "lucide-react";
import { useRef, useState } from "react";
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
import { api } from "@/lib/api";
import { type Agent, SkillSchema } from "@/lib/workflow-model";
import { type SkillScanResponse, SkillScanResult } from "@/shared/skills.mts";

type Skill = Agent["skills"][number];
/** Scans are read-only. A separate explicit import copies selected instructions into the agent. */
export function AgentSkillLibrary({
  agents,
  workspaceSkills = [],
  onImport,
  triggerLabel,
  row = false,
  compact = false,
  existingSkills = [],
}: {
  agents: Agent[];
  workspaceSkills?: Skill[];
  row?: boolean;
  triggerLabel?: string;
  compact?: boolean;
  existingSkills?: Skill[];
  onImport?: (skills: Skill[]) => unknown;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SkillScanResponse>({
    folders: [],
    skills: [],
    truncated: false,
  });
  const [selected, setSelected] = useState<string[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const librarySkills = [
    ...workspaceSkills.map((skill) => ({
      agent: { id: "workspace", name: t("pages.agents.list.skillLibrary") },
      skill,
    })),
    ...agents.flatMap((agent) => agent.skills.map((skill) => ({ agent, skill }))),
  ].filter(({ skill }) =>
    `${skill.name} ${skill.description}`.toLowerCase().includes(query.toLowerCase()),
  );
  const duplicate = (skill: Skill) =>
    existingSkills.some(
      (existing) =>
        (skill.sourcePath && existing.sourcePath === skill.sourcePath) ||
        (existing.name === skill.name &&
          JSON.stringify(existing.execution) === JSON.stringify(skill.execution)),
    );
  async function scan() {
    setBusy(true);
    setError("");
    try {
      const data = SkillScanResult.parse(await api("/api/skills/scan", {}));
      setResult(data);
      setSelected(data.skills.filter(({ skill }) => !duplicate(skill)).map(({ path }) => path));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function importFiles(files: File[]) {
    setError("");
    try {
      const selected = files.filter((file) => file.name.toLowerCase() === "skill.md");
      if (!selected.length || selected.length > 100 || selected.some((file) => file.size > 256_000))
        throw Error(t("pages.agents.editor.importLimits"));
      const skills = await Promise.all(
        selected.map(async (file) => {
          const text = await file.text();
          const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
          const name =
            /^name:\s*["']?([^\n"']+)/m.exec(text)?.[1]?.trim() ||
            /^#\s+(.+)$/m.exec(body)?.[1] ||
            file.webkitRelativePath.split("/").at(-2) ||
            "skill";
          const path = file.webkitRelativePath || file.name;
          return {
            path,
            skill: SkillSchema.parse({
              id: crypto.randomUUID(),
              name,
              description: body.split(/\n\s*\n/)[0].replace(/^#+\s*/, ""),
              sourcePath: path,
              execution: { kind: "instructions", text: body },
            }),
          };
        }),
      );
      setResult({
        folders: [
          {
            path: selected[0].webkitRelativePath.split("/")[0] || "selected",
            count: skills.length,
            status: "scanned",
          },
        ],
        skills,
        truncated: false,
      });
      setSelected(skills.filter(({ skill }) => !duplicate(skill)).map(({ path }) => path));
    } catch (error) {
      setError((error as Error).message);
    }
  }
  async function commit() {
    setBusy(true);
    setError("");
    try {
      const saved = await onImport?.(
        result.skills
          .filter(({ path, skill }) => selected.includes(path) && !duplicate(skill))
          .map(({ skill }) => ({ ...skill, id: crypto.randomUUID() })),
      );
      if (saved !== false) setOpen(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        variant={compact && !row ? "workspace" : "workspaceText"}
        className={
          row
            ? "gap-[7px] font-mono text-[9px] text-accent-label"
            : compact
              ? "h-auto min-h-0 rounded-[6px] px-[9px] py-[5px] text-[11.5px]"
              : undefined
        }
        onClick={() => {
          setOpen(true);
          if (onImport) void scan();
        }}
      >
        {row ? <Plus className="size-3" /> : !compact && <Library size={13} />}
        {triggerLabel ||
          t(row ? "pages.agents.editor.scanFolders" : "pages.agents.list.skillLibrary")}
        {compact && !row && <Package size={13} />}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="w-[560px] max-w-[calc(100vw-32px)]! max-h-[85dvh] gap-[14px] overflow-y-auto rounded-[14px] border-input bg-secondary shadow-[0_18px_52px_var(--shadow)] p-[22px]"
          data-testid="skill-scan-dialog"
        >
          <DialogHeader className="flex-row items-center gap-3 text-left">
            <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-accent-tint text-accent-label">
              <FolderSearch size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-[19px] leading-[23px] font-semibold">
                {t(onImport ? "pages.agents.skills.scanTitle" : "pages.agents.list.skillLibrary")}
              </DialogTitle>
              <DialogDescription className="mt-[3px] text-[11.5px] leading-[1.45]">
                {t(
                  onImport
                    ? "pages.agents.skills.scanSubtitle"
                    : "pages.agents.editor.libraryDescription",
                )}
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="h-[17px] rounded-[4px] border border-border bg-secondary px-[5px] font-mono text-[8.5px]"
            >
              esc
            </Button>
          </DialogHeader>
          {onImport ? (
            <>
              <div>
                <p className="mb-[7px] text-[8.5px] text-muted-foreground">
                  {t("pages.agents.skills.scanned")}
                </p>
                <div className="flex flex-wrap gap-[6px]">
                  {result.folders.map((folder) => (
                    <span
                      key={folder.path}
                      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-[5px] border border-border bg-card px-[7px] py-[4px] font-mono text-[9px] leading-[12px]"
                    >
                      <span className="min-w-0 break-all">{folder.path}</span>
                      <span className="whitespace-nowrap">
                        ·{" "}
                        {folder.status === "scanned"
                          ? t("pages.agents.skills.found", { count: folder.count })
                          : t(`pages.agents.skills.${folder.status}`)}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="overflow-hidden rounded-[10px] border border-border bg-card">
                <p className="border-b border-border bg-secondary px-3 py-2 text-[9px] text-muted-foreground">
                  {t("pages.agents.skills.found", { count: result.skills.length })}
                </p>
                {result.skills.map(({ path, skill }) => (
                  <label
                    key={path}
                    className="m-0! flex! items-center gap-[10px] border-b border-border px-3 py-[9px] last:border-0 max-[480px]:grid! max-[480px]:grid-cols-[13px_minmax(0,1fr)]"
                  >
                    <input
                      type="checkbox"
                      className="m-0! mt-1! size-[13px]! min-h-0! p-0! shrink-0! accent-primary"
                      checked={selected.includes(path) && !duplicate(skill)}
                      disabled={busy || duplicate(skill)}
                      onChange={(e) =>
                        setSelected((current) =>
                          e.target.checked ? [...current, path] : current.filter((p) => p !== path),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[11.5px] font-normal text-foreground leading-[15px]">
                        {skill.name}
                      </b>
                      <small className="mt-[2px] block text-[9.5px] leading-[13px] text-muted-foreground">
                        {skill.description}
                      </small>
                    </span>
                    <span className="max-w-[40%] break-all text-right font-mono text-[8.5px] max-[480px]:col-start-2 max-[480px]:max-w-full max-[480px]:text-left text-muted-foreground">
                      {path}
                      {duplicate(skill) && (
                        <span className="mt-1 inline-block rounded-[4px] border border-border bg-card px-[5px] py-[2px] text-[8.5px]">
                          {t("pages.agents.skills.alreadyImported")}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
                {!result.skills.length && (
                  <p className="p-3 text-[10px] text-muted-foreground">
                    {t(busy ? "pages.agents.skills.scanning" : "pages.agents.skills.noResults")}
                  </p>
                )}
              </div>
              <div className="flex items-center">
                <Button
                  variant="workspace"
                  disabled={busy}
                  onClick={() => picker.current?.click()}
                  className="h-[30px] shrink-0 gap-[6px] rounded-[7px] border border-border bg-secondary px-[10px] py-0 text-[10px] font-normal"
                >
                  <FolderOpen className="size-[13px]" />
                  {t("pages.agents.skills.chooseFolder")}
                </Button>
              </div>
              <input
                ref={picker}
                type="file"
                multiple
                {...{ webkitdirectory: "" }}
                hidden
                onChange={(e) => {
                  void importFiles(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
              />

              {result.truncated && (
                <p className="text-[10px] text-warning-foreground">
                  {t("pages.agents.skills.truncated")}
                </p>
              )}
            </>
          ) : (
            <>
              <Input
                aria-label={t("pages.agents.editor.filterSkills")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {librarySkills.map(({ agent, skill }) => (
                <p key={`${agent.id}:${skill.id}`} className="border-b border-border pb-2 text-xs">
                  {skill.name}
                  <small className="block text-muted-foreground">
                    {agent.name} · {skill.description}
                  </small>
                </p>
              ))}
            </>
          )}
          {!onImport && !librarySkills.length && (
            <p className="text-[11px] text-muted-foreground">{t("pages.agents.editor.noSkills")}</p>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-[13px]">
            {onImport && (
              <p className="min-w-[160px] flex-1 max-[480px]:basis-full text-[8.5px] text-muted-foreground">
                {t("pages.agents.skills.importHint")}
              </p>
            )}
            <Button
              className="h-[30px] px-[11px] text-[11px]"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t("pages.agents.editor.cancel")}
            </Button>
            {onImport && (
              <Button
                variant="primary"
                className="h-[30px] px-[11px] text-[11px]"
                disabled={busy || !selected.length}
                onClick={() => void commit()}
              >
                <Download size={12} />
                {t("pages.agents.skills.importSelected", { count: selected.length })}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
