import { ArrowUpRight, FileText, History, Image as ImageIcon, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DiffViewer } from "@/components/workspace/diff-viewer";
import { TaskMarkdown } from "@/components/workspace/task-editor";
import {
  artifactName,
  artifactProducer,
  artifactReferences,
  artifactSize,
  artifactStale,
  artifactType,
} from "@/lib/artifacts";
import type { Artifact } from "@/shared/contracts.mts";
import type { RunDetail } from "@/types";
export function previewCommand(bytes?: Uint8Array): Record<string, unknown> | null {
  if (!bytes) return null;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "argv" in parsed)
      return parsed as Record<string, unknown>;
  } catch {
    /* Unstructured logs remain verbatim. */
  }
  return null;
}
export function previewBadge(artifact: Artifact) {
  const type = artifactType(artifact),
    extension = artifactName(artifact).split(".").at(-1)?.toUpperCase();
  return type === "markdown"
    ? "MD"
    : type === "command"
      ? "CMD"
      : extension && extension.length <= 5
        ? extension
        : type === "script"
          ? "CODE"
          : "FILE";
}
export function PreviewHeader({
  artifact,
  bytes,
  onOpen,
  stale = false,
}: {
  artifact: Artifact;
  bytes?: Uint8Array;
  onOpen?: () => void;
  stale?: boolean;
}) {
  const { t } = useTranslation(),
    type = artifactType(artifact),
    command = previewCommand(bytes),
    text = bytes ? new TextDecoder().decode(bytes) : "";
  const title =
    command && Array.isArray(command.argv)
      ? command.argv.map(String).join(" ")
      : artifactName(artifact);
  const time = new Date(artifact.createdAt).toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
  const language = artifactName(artifact).endsWith(".sh")
    ? "bash"
    : artifactName(artifact).split(".").at(-1) || "";
  const meta =
    type === "script" && bytes
      ? `${language} · ${t("app.artifactViewer.lines", { count: text.split("\n").length })}`
      : type === "command"
        ? time
        : type === "markdown"
          ? `${artifactSize(artifact.size)} · ${time}`
          : artifactSize(artifact.size);
  return (
    <Button
      title={title}
      aria-label={title}
      disabled={!onOpen}
      onClick={onOpen}
      className="flex h-[30px] min-h-[30px] w-full shrink-0 items-center justify-start gap-[7px] rounded-none border-0 bg-transparent px-[10px] py-0 text-left font-normal hover:bg-accent/40"
    >
      <span
        className={`shrink-0 rounded-[4px] px-[5px] py-[2px] font-mono text-[7.5px] leading-[10px] tracking-[0.5px] ${type === "markdown" ? "bg-info-tint text-info" : type === "script" ? "bg-accent-tint text-accent-text" : "bg-accent text-subtle-foreground"}`}
      >
        {previewBadge(artifact)}
      </span>
      <span className="min-w-0 max-w-[55%] truncate font-mono text-[10px] leading-[13px] text-foreground">
        {title}
      </span>
      <span className="min-w-0 truncate font-mono text-[8.5px] leading-[11px] text-muted-foreground">
        {meta}
      </span>
      {stale && (
        <span className="ml-auto shrink-0 rounded-[4px] bg-review-tint px-[5px] py-[2px] font-mono text-[8px] leading-[10px] text-warning-foreground">
          {t("app.artifacts.stale")}
        </span>
      )}
      <ArrowUpRight
        className={`${stale ? "" : "ml-auto"} size-[10px] shrink-0 text-muted-foreground`}
      />
    </Button>
  );
}
export function ArtifactPreview({
  artifact,
  bytes,
  detail,
  onOpen,
}: {
  artifact: Artifact;
  bytes: Uint8Array;
  detail?: RunDetail | null;
  onOpen?: () => void;
}) {
  const { t } = useTranslation(),
    type = artifactType(artifact),
    text = new TextDecoder().decode(bytes),
    command = previewCommand(bytes),
    stale = artifactStale(artifact, detail);
  if (type === "diff")
    return (
      <div className="min-h-0 flex-1 overflow-hidden">
        <DiffViewer text={text} compact />
      </div>
    );
  if (type === "asset")
    return <AssetPreview artifact={artifact} bytes={bytes} detail={detail} onOpen={onOpen} />;
  if (type === "markdown")
    return (
      <div
        data-testid="artifact-markdown-preview"
        className="min-h-0 flex-1 overflow-hidden px-[10px] py-[8px] text-[9.5px] leading-[1.45] text-subtle-foreground [&_h1]:mb-[6px] [&_h1]:text-[10.5px] [&_h1]:font-semibold [&_h1]:leading-[13px] [&_h1]:text-foreground [&_h2]:mb-[6px] [&_h2]:text-[10.5px] [&_h2]:font-semibold [&_h2]:leading-[13px] [&_h2]:text-foreground [&_h3]:text-[10px] [&_p]:my-[6px] [&_p]:leading-[1.45] [&_ul]:list-disc [&_ul]:pl-[14px] [&_ol]:list-decimal [&_ol]:pl-[14px] [&_li]:my-[2px] [&_code]:font-mono [&_code]:text-[8.5px] [&_pre]:overflow-hidden [&_a]:text-accent-text [&_img]:max-h-[40px] [&_img]:max-w-full [&_:first-child]:mt-0"
      >
        <TaskMarkdown value={text} />
      </div>
    );
  if (type === "script")
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-[7px] px-[10px] py-[8px]">
        <div className="min-h-0 flex-1 overflow-hidden rounded-[6px] bg-code-bg px-[9px] py-[7px]">
          <ol className="space-y-[4px] font-mono text-[8.5px] leading-[11px]">
            {text
              .split("\n")
              .slice(0, 3)
              .map((line, index) => (
                <li key={String(index)} className="flex gap-[9px] whitespace-pre">
                  <span className="w-[12px] shrink-0 text-right text-[8px] text-muted-foreground select-none">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <code className="min-w-0 truncate text-subtle-foreground">{line || " "}</code>
                </li>
              ))}
          </ol>
        </div>
        <div className="flex h-[12px] shrink-0 items-center justify-between gap-[7px]">
          <span className="flex min-w-0 items-center gap-[7px] truncate font-mono text-[8px] text-muted-foreground">
            <Terminal className="size-[9px] shrink-0" />
            {detail
              ? `${t("modules.stepInspector.step")} ${artifactProducer(artifact, detail).number} · `
              : ""}
            {t("app.preview.readOnly")}
          </span>
          <Button
            disabled={!onOpen}
            onClick={onOpen}
            className="h-auto shrink-0 border-0 bg-transparent p-0 text-[9px] font-normal text-accent-text"
          >
            {t("app.preview.openScript")} →
          </Button>
        </div>
      </div>
    );
  const code =
    typeof command?.code === "number"
      ? command.code
      : typeof command?.exitCode === "number"
        ? command.exitCode
        : null;
  const output =
    typeof command?.stdout === "string"
      ? command.stdout
      : typeof command?.output === "string"
        ? command.output
        : "";
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[6px] px-[10px] py-[8px]">
      <div className="min-h-0 flex-1 overflow-hidden rounded-[6px] bg-code-bg px-[9px] py-[7px] font-mono text-[8.5px] leading-[11px]">
        {command ? (
          <>
            <p className="truncate">
              <span className="mr-[7px] text-[9px] text-accent-text">$</span>
              <span className="text-foreground">
                {Array.isArray(command.argv) ? command.argv.map(String).join(" ") : ""}
              </span>
            </p>
            <pre
              className={`mt-[4px] max-h-[22px] overflow-hidden whitespace-pre-wrap break-words leading-[11px] ${code === 0 ? "text-success-foreground" : code !== null ? "text-destructive-foreground" : "text-subtle-foreground"}`}
            >
              {output}
            </pre>
            {typeof command.stderr === "string" && command.stderr && (
              <pre className="max-h-[11px] overflow-hidden whitespace-pre-wrap break-words text-destructive-foreground">
                {command.stderr}
              </pre>
            )}
            <p className="mt-[4px] font-mono text-[8px] text-muted-foreground">
              {t("app.artifacts.exit")} {code ?? "—"} ·{" "}
              {new Date(artifact.createdAt).toLocaleTimeString([], { hour12: false })}
            </p>
          </>
        ) : (
          <pre className="whitespace-pre-wrap break-words text-subtle-foreground">{text}</pre>
        )}
      </div>
      {stale && (
        <p
          className="flex h-[11px] shrink-0 items-center gap-[6px] truncate font-mono text-[8px] leading-[11px] text-warning-foreground"
          title={t("app.artifacts.staleReason")}
        >
          <History className="size-[9px] shrink-0" />
          <span className="truncate">{t("app.artifacts.staleReason")}</span>
        </p>
      )}
    </div>
  );
}
function AssetPreview({
  artifact,
  bytes,
  detail,
  onOpen,
}: {
  artifact: Artifact;
  bytes: Uint8Array;
  detail?: RunDetail | null;
  onOpen?: () => void;
}) {
  const { t } = useTranslation(),
    [url, setUrl] = useState(""),
    [dimensions, setDimensions] = useState("");
  const text = new TextDecoder().decode(bytes.slice(0, 12));
  const mime =
    bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
      ? "image/png"
      : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        ? "image/jpeg"
        : /^GIF8[79]a/.test(text)
          ? "image/gif"
          : text.startsWith("RIFF") && text.slice(8, 12) === "WEBP"
            ? "image/webp"
            : null;
  useEffect(() => {
    if (!mime) return;
    const reader = new FileReader();
    reader.onload = () => setUrl(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: mime }));
    return () => {
      reader.onload = null;
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [bytes, mime]);
  const references = artifactReferences(artifact, detail);
  return (
    <div className="flex min-h-0 flex-1 items-center gap-[10px] px-[10px] py-[8px]">
      <Button
        disabled={!onOpen}
        onClick={onOpen}
        aria-label={t("app.preview.preview")}
        className="h-[34px] w-[52px] shrink-0 overflow-hidden rounded-[5px] border border-border bg-accent p-0"
      >
        {url ? (
          <img
            src={url}
            alt={artifactName(artifact)}
            className="h-full w-full object-contain"
            onLoad={(event) =>
              setDimensions(
                `${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}`,
              )
            }
          />
        ) : mime ? (
          <ImageIcon className="size-[13px] text-muted-foreground" />
        ) : (
          <FileText className="size-[13px] text-muted-foreground" />
        )}
      </Button>
      <div className="min-w-0 flex-1 space-y-[4px]">
        <p className="truncate font-mono text-[8px] leading-[10px] text-muted-foreground">
          {previewBadge(artifact)}
          {dimensions ? ` · ${dimensions}` : ""} ·{" "}
          {new Date(artifact.createdAt).toLocaleTimeString([], {
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
        <div className="flex min-w-0 items-center gap-[5px]">
          {references.slice(0, 2).map((ref) => (
            <span
              key={ref.id}
              className="max-w-[130px] truncate rounded-[4px] border border-border bg-accent px-[5px] py-px font-mono text-[8px] leading-[10px] text-muted-foreground"
            >
              {t("app.preview.usedBy", { criterion: ref.criterionId })}
            </span>
          ))}
          <span className="truncate rounded-[4px] border border-border bg-accent px-[5px] py-px font-mono text-[8px] leading-[10px] text-muted-foreground">
            {artifact.kind === "screenshot"
              ? t("app.preview.screenshot")
              : t("app.artifacts.types.asset")}
          </span>
          <Button
            disabled={!onOpen}
            onClick={onOpen}
            className="h-auto border-0 bg-transparent p-0 text-[9px] font-normal text-accent-text"
          >
            {t("app.preview.preview")}
          </Button>
        </div>
      </div>
    </div>
  );
}
