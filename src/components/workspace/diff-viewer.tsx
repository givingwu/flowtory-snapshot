import { ChevronDown, ChevronRight, Copy, FileCode } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { type DiffFile, type DiffLine, parseDiff, splitDiffLines } from "@/lib/diff";
export function DiffViewer({
  text,
  compact = false,
  mode: controlledMode,
  onModeChange,
  showHeader = true,
}: {
  text: string;
  compact?: boolean;
  mode?: "unified" | "split";
  onModeChange?: (mode: "unified" | "split") => void;
  showHeader?: boolean;
}) {
  const { t } = useTranslation();
  const files = useMemo(() => parseDiff(text), [text]);
  const [localMode, setMode] = useState<"unified" | "split">("unified");
  const mode = controlledMode || localMode;
  const change = (value: "unified" | "split") => {
    setMode(value);
    onModeChange?.(value);
  };
  return (
    <div
      data-testid="diff-viewer"
      className={`min-w-0 ${compact ? "max-h-[170px] overflow-hidden" : "space-y-[14px]"}`}
    >
      {showHeader && !compact && (
        <header className="flex flex-wrap items-center gap-[8px] rounded-[10px] bg-card px-[15px] py-[13px] ring-1 ring-inset ring-border">
          <Stats files={files} />
          <div className="ml-auto">
            <DiffModes mode={mode} onChange={change} />
          </div>
        </header>
      )}
      {!files.length ? (
        <div className="rounded-[8px] bg-code-bg p-[12px]">
          <p className="mb-[8px] text-[10px] text-muted-foreground">{t("app.diff.unparsed")}</p>
          <pre className="overflow-auto whitespace-pre font-mono text-[10px]">{text}</pre>
        </div>
      ) : (
        files
          .slice(0, compact ? 1 : undefined)
          .map((file, index) => (
            <DiffFileCard
              key={file.id}
              file={file}
              defaultOpen={index === 0}
              mode={mode}
              compact={compact}
            />
          ))
      )}
    </div>
  );
}
export function Stats({ files }: { files: DiffFile[] }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="rounded-[4px] bg-accent px-[7px] py-[3px] font-mono text-[9.5px] text-subtle-foreground">
        {t("app.diff.files", { count: files.length })}
      </span>
      <span className="rounded-[4px] bg-pass-tint px-[7px] py-[3px] font-mono text-[9.5px] text-success-foreground">
        +{files.reduce((sum, file) => sum + file.additions, 0)}
      </span>
      <span className="rounded-[4px] bg-fail-tint px-[7px] py-[3px] font-mono text-[9.5px] text-destructive-foreground">
        −{files.reduce((sum, file) => sum + file.deletions, 0)}
      </span>
    </>
  );
}
export function DiffModes({
  mode,
  onChange,
}: {
  mode: "unified" | "split";
  onChange: (mode: "unified" | "split") => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset
      className="m-0 flex min-w-0 h-[28px] gap-[3px] rounded-[7px] border border-border bg-secondary p-[3px]"
      aria-label={t("app.diff.mode")}
    >
      {(["unified", "split"] as const).map((value) => (
        <Button
          key={value}
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={`h-auto w-[86px] rounded-[5px] border-0 px-[6px] py-0 text-[10.5px] font-normal ${mode === value ? "bg-accent text-foreground ring-1 ring-inset ring-border" : "bg-transparent text-muted-foreground"}`}
        >
          {t(`app.diff.${value}`)}
        </Button>
      ))}
    </fieldset>
  );
}
function DiffFileCard({
  file,
  defaultOpen,
  mode,
  compact,
}: {
  file: DiffFile;
  defaultOpen: boolean;
  mode: "unified" | "split";
  compact: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen),
    [limit, setLimit] = useState(400),
    [error, setError] = useState("");
  let remaining = compact ? 5 : limit;
  const visible = file.hunks
    .map((hunk) => {
      const lines = hunk.lines.slice(0, Math.max(0, remaining));
      remaining -= lines.length;
      return { ...hunk, lines };
    })
    .filter((hunk) => hunk.lines.length);
  const lineCount = file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
  return (
    <section
      data-diff-file={file.path}
      className="min-w-0 overflow-hidden rounded-[10px] bg-card ring-1 ring-inset ring-border"
    >
      {!compact && (
        <header className="flex h-[36px] min-w-0 items-center gap-[8px] bg-secondary px-[12px]">
          <Button
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="h-full min-w-0 flex-1 justify-start gap-[8px] rounded-none border-0 bg-transparent p-0 font-mono text-[11px] font-semibold"
          >
            <span className="shrink-0 text-muted-foreground">
              {open ? (
                <ChevronDown className="size-[12px]" />
              ) : (
                <ChevronRight className="size-[12px]" />
              )}
            </span>
            <FileCode className="size-[13px] shrink-0 text-subtle-foreground" />
            <span
              className="min-w-0 truncate"
              title={file.renamed ? `${file.oldPath} → ${file.newPath}` : file.path}
            >
              {file.renamed ? `${file.oldPath} → ${file.newPath}` : file.path}
            </span>
            <span className="flex h-[18px] shrink-0 gap-[5px] rounded-[4px] bg-accent px-[6px] py-[3px] text-[9px] font-normal leading-[12px]">
              <span className="text-success-foreground">+{file.additions}</span>
              <span className="text-destructive-foreground">−{file.deletions}</span>
            </span>
          </Button>
          {!compact && (
            <>
              <span className="shrink-0 text-[8.5px] text-muted-foreground max-[760px]:hidden">
                {file.binary
                  ? t("app.diff.binary")
                  : t("app.diff.hunks", { count: file.hunks.length })}
              </span>
              <Button
                aria-label={t("app.diff.copyFile", { path: file.path })}
                className="size-[16px] shrink-0 border-0 bg-transparent p-0 text-muted-foreground"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(file.raw)
                    .catch((cause) => setError(cause.message))
                }
              >
                <Copy className="size-[12px]" />
              </Button>
            </>
          )}
        </header>
      )}
      {error && (
        <p role="alert" className="p-[8px] text-[10px] text-destructive-foreground">
          {error}
        </p>
      )}
      {open && (
        <div className="overflow-x-auto bg-code-bg font-mono" data-diff-mode={mode}>
          {!compact &&
            file.metadata.map((line, index) => (
              <div
                key={String(index)}
                className="min-h-[19px] whitespace-pre px-[12px] text-[9px] leading-[19px] text-muted-foreground"
              >
                {line}
              </div>
            ))}
          {file.binary && (
            <p className="px-[12px] py-[10px] text-[10px] text-muted-foreground">
              {t("app.diff.binaryNote")}
            </p>
          )}
          {visible.map((hunk) => (
            <div key={`${hunk.oldStart}-${hunk.newStart}`}>
              <div className="min-h-[22px] whitespace-pre bg-secondary px-[12px] text-[9.5px] leading-[22px] text-muted-foreground">
                {hunk.header}
              </div>
              {mode === "unified"
                ? hunk.lines.map((line, i) => <UnifiedLine key={String(i)} line={line} />)
                : splitDiffLines(hunk.lines).map((row, i) => (
                    <div
                      key={String(i)}
                      className="grid min-w-[600px] grid-cols-2 divide-x divide-border"
                    >
                      <SplitLine line={row.old} side="old" />
                      <SplitLine line={row.new} side="new" />
                    </div>
                  ))}
            </div>
          ))}
          {!file.binary && !file.hunks.length && (
            <p className="px-[12px] py-[10px] text-[10px] text-muted-foreground">
              {t("app.diff.metadataOnly")}
            </p>
          )}
          {!compact && lineCount > limit && (
            <Button
              onClick={() => setLimit((value) => value + 400)}
              className="m-[9px] h-[26px] text-[10px]"
            >
              {t("app.diff.more", { count: lineCount - limit })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
const tone = (line: DiffLine | null) =>
  line?.kind === "add" ? "bg-pass-tint-soft" : line?.kind === "delete" ? "bg-fail-tint" : "";
function UnifiedLine({ line }: { line: DiffLine }) {
  return (
    <div
      data-diff-line={line.kind}
      className={`flex min-h-[20px] min-w-max gap-[4px] whitespace-pre text-[10px] leading-[20px] ${tone(line)}`}
    >
      <span className="w-[30px] shrink-0 text-right text-[9px] text-muted-foreground select-none">
        {line.old}
      </span>
      <span className="w-[30px] shrink-0 text-right text-[9px] text-muted-foreground select-none">
        {line.new}
      </span>
      <span
        className={`w-[14px] shrink-0 text-center select-none ${line.kind === "add" ? "text-success-foreground" : line.kind === "delete" ? "text-destructive-foreground" : "text-muted-foreground"}`}
      >
        {line.kind === "add" ? "+" : line.kind === "delete" ? "−" : ""}
      </span>
      <code className="pr-[12px] text-foreground">{line.text}</code>
    </div>
  );
}
function SplitLine({ line, side }: { line: DiffLine | null; side: "old" | "new" }) {
  return (
    <div
      data-diff-side={side}
      className={`flex min-h-[20px] min-w-0 gap-[6px] overflow-x-auto whitespace-pre text-[10px] leading-[20px] ${tone(line)}`}
    >
      <span className="w-[30px] shrink-0 text-right text-[9px] text-muted-foreground select-none">
        {line?.[side]}
      </span>
      <span className="w-[10px] shrink-0 text-muted-foreground select-none">
        {line?.kind === "add" ? "+" : line?.kind === "delete" ? "−" : ""}
      </span>
      <code className="pr-[12px] text-foreground">{line?.text}</code>
    </div>
  );
}
