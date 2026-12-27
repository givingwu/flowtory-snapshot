import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ArtifactPreview, PreviewHeader } from "@/components/workspace/artifact-preview";
import { ContentViewer } from "@/components/workspace/content-viewer";
import { DiffViewer } from "@/components/workspace/diff-viewer";
import { TaskMarkdown } from "@/components/workspace/task-editor";
import { artifactName, artifactStale, artifactType, artifactUrl } from "@/lib/artifacts";
import type { Artifact } from "@/shared/contracts.mts";
import type { RunDetail } from "@/types";
export function useArtifact(runId: string, artifact: Artifact) {
  return useQuery({
    queryKey: ["artifact-bytes", runId, artifact.id, artifact.digest],
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(artifactUrl(runId, artifact.id), { signal });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw Error(error?.error || `HTTP ${response.status}`);
      }
      return new Uint8Array(await response.arrayBuffer());
    },
  });
}

export function ArtifactBody({
  artifact,
  bytes,
  compact = false,
}: {
  artifact: Artifact;
  bytes: Uint8Array;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const type = artifactType(artifact);
  const text = new TextDecoder().decode(bytes);
  const [zoom, setZoom] = useState(false);
  const [assetUrl, setAssetUrl] = useState("");
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const gif = text.startsWith("GIF87a") || text.startsWith("GIF89a");
  const webp = text.startsWith("RIFF") && text.slice(8, 12) === "WEBP";
  const mime = png
    ? "image/png"
    : jpeg
      ? "image/jpeg"
      : gif
        ? "image/gif"
        : webp
          ? "image/webp"
          : "application/octet-stream";
  const image = mime.startsWith("image/");
  useEffect(() => {
    if (type !== "asset") return;
    if (image) {
      const reader = new FileReader();
      reader.onload = () => setAssetUrl(typeof reader.result === "string" ? reader.result : "");
      reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: mime }));
      return () => {
        reader.onload = null;
        if (reader.readyState === FileReader.LOADING) reader.abort();
      };
    }
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }));
    setAssetUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes, mime, type, image]);
  if (type === "asset" && compact)
    return (
      <div className="flex h-[50px] items-center gap-[10px] px-[10px] py-[8px]">
        {image && assetUrl ? (
          <img
            src={assetUrl}
            alt={artifactName(artifact)}
            className="h-[34px] w-[52px] shrink-0 rounded-[4px] border border-border bg-background object-contain"
          />
        ) : (
          <span className="grid h-[34px] w-[52px] place-items-center rounded-[4px] border border-border font-mono text-[8px] text-muted-foreground">
            FILE
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-[9px] text-subtle-foreground">{artifactName(artifact)}</p>
          <a
            href={assetUrl}
            download={artifactName(artifact)}
            className="font-mono text-[8px] text-accent-text"
          >
            {t("app.artifacts.download")}
          </a>
        </div>
      </div>
    );
  if (type === "asset")
    return (
      <div
        className={compact ? "space-y-[4px] p-[8px_10px] text-[8px]" : "space-y-[10px] p-[12px]"}
      >
        {image && assetUrl ? (
          <Button
            className={`h-auto w-full overflow-auto border-0 bg-background p-0 ${zoom ? "max-h-none" : "max-h-[420px]"}`}
            aria-label={t("app.artifacts.zoom")}
            onClick={() => setZoom(!zoom)}
          >
            <img
              src={assetUrl}
              alt={artifactName(artifact)}
              className={zoom ? "max-w-none" : "max-h-[400px] max-w-full object-contain"}
            />
          </Button>
        ) : (
          <p className="rounded-[8px] border border-dashed border-border p-[24px] text-center text-muted-foreground">
            {t("app.artifacts.document")}
          </p>
        )}
        <a
          href={assetUrl}
          download={artifactName(artifact)}
          className="text-[10px] text-accent-text underline"
        >
          {t("app.artifacts.download")}
        </a>
      </div>
    );
  if (type === "markdown")
    return (
      <div
        className={`text-[11.5px] leading-[1.6] text-subtle-foreground break-words [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_h1]:text-[19px] [&_h1]:font-semibold [&_h1]:leading-[1.25] [&_h1]:mb-[11px] [&_h2]:text-[13px] [&_h2]:font-semibold [&_h2]:mt-[16px] [&_h3]:font-semibold [&_p]:my-[8px] [&_ul]:list-disc [&_ul]:pl-[20px] [&_ol]:list-decimal [&_ol]:pl-[20px] [&_li]:my-[4px] [&_pre]:overflow-auto [&_pre]:rounded-[8px] [&_pre]:bg-background [&_pre]:p-[9px_11px] [&_pre]:border [&_pre]:border-border [&_pre]:text-[10px] [&_code]:font-mono [&_table]:w-full [&_table]:rounded-[7px] [&_table]:border [&_table]:border-border [&_thead]:bg-secondary [&_table]:my-[12px] [&_th]:border-b [&_th]:border-border [&_th]:p-[6px_9px] [&_th]:text-left [&_td]:border-b [&_td]:border-border [&_td]:p-[6px_9px] [&_blockquote]:border [&_blockquote]:border-info-tint-line [&_blockquote]:rounded-[8px] [&_blockquote]:bg-info-tint [&_blockquote]:p-[9px_11px] [&_a]:text-accent-label [&_a]:underline [&_img]:max-w-full ${compact ? "p-[8px_10px] max-h-[80px] overflow-hidden text-[9.5px] [&_h1]:text-[11px] [&_h1]:mb-[4px] [&_h2]:text-[10px] [&_h2]:mt-[4px] [&_p]:my-[4px]" : "p-[18px_22px]"}`}
      >
        <TaskMarkdown value={text} />
      </div>
    );
  if (type === "diff") return <DiffViewer text={text} compact={compact} />;
  if (type === "script")
    return (
      <div
        className={`overflow-auto bg-background py-[10px] font-mono text-[10px] leading-[20px] ${compact ? "max-h-[76px]" : ""}`}
      >
        <ol>
          {text
            .split("\n")
            .slice(0, compact ? 3 : undefined)
            .map((line, index) => (
              <li key={String(index)} className="flex whitespace-pre">
                <span className="sticky left-0 w-[42px] shrink-0 bg-background px-[10px] text-right text-muted-foreground select-none">
                  {index + 1}
                </span>
                <code className="pr-[14px] text-subtle-foreground">{line || " "}</code>
              </li>
            ))}
        </ol>
      </div>
    );
  let command: Record<string, unknown> | null = null;
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value) && "argv" in value)
      command = value as Record<string, unknown>;
  } catch {
    /* Preserve unstructured output below. */
  }
  if (command)
    return (
      <div
        className={compact ? "space-y-[4px] p-[8px_10px] text-[8px]" : "space-y-[10px] p-[12px]"}
      >
        <div
          className={`overflow-auto rounded-[4px] bg-background font-mono ${compact ? "p-[6px_8px] text-[8px] leading-[13px]" : "p-[12px] text-[10px] leading-[19px]"}`}
        >
          <p className="text-accent-text">
            $ {Array.isArray(command.argv) ? command.argv.map(String).join(" ") : ""}
          </p>
          {!compact && typeof command.cwd === "string" && (
            <p className="text-muted-foreground">cwd {command.cwd}</p>
          )}
          <pre
            className={`${compact ? "max-h-[30px]" : "max-h-[65vh]"} overflow-auto whitespace-pre-wrap break-words text-subtle-foreground`}
          >
            {typeof command.stdout === "string"
              ? command.stdout
              : typeof command.output === "string"
                ? command.output
                : ""}
          </pre>
          {typeof command.stderr === "string" && command.stderr && (
            <pre className="whitespace-pre-wrap break-words text-destructive-foreground">
              {command.stderr}
            </pre>
          )}
        </div>
        <p className="font-mono text-[9px] text-muted-foreground">
          {t("app.artifacts.exit")}{" "}
          {typeof command.code === "number"
            ? command.code
            : typeof command.exitCode === "number"
              ? command.exitCode
              : "—"}
        </p>
      </div>
    );
  return compact ? (
    <pre className="max-h-[80px] overflow-auto whitespace-pre-wrap break-words bg-background p-[12px] font-mono text-[9px] leading-[17px]">
      {text}
    </pre>
  ) : (
    <ContentViewer content={text} kind={artifact.kind} />
  );
}
export function ArtifactCard({
  runId,
  artifact,
  detail,
  onOpen,
}: {
  runId: string;
  artifact: Artifact;
  detail?: RunDetail | null;
  onOpen?: () => void;
}) {
  const { t } = useTranslation();
  const query = useArtifact(runId, artifact);
  const type = artifactType(artifact);
  return (
    <article
      className={`flex min-w-0 flex-col overflow-hidden rounded-[8px] border-0 bg-secondary ring-1 ring-inset ring-border ${type === "markdown" ? "h-[110px]" : type === "asset" ? "h-[80px]" : "h-[119px]"}`}
      data-artifact-type={type}
    >
      <PreviewHeader
        artifact={artifact}
        bytes={query.data}
        onOpen={onOpen}
        stale={artifactStale(artifact, detail)}
      />
      {query.isPending ? (
        <p role="status" className="p-[10px] text-[9px] text-muted-foreground">
          {t("app.viewer.loading")}
        </p>
      ) : query.isError ? (
        <p role="alert" className="p-[10px] text-[9px] text-destructive-foreground">
          {query.error.message}
        </p>
      ) : (
        <ArtifactPreview artifact={artifact} bytes={query.data} detail={detail} onOpen={onOpen} />
      )}
    </article>
  );
}
