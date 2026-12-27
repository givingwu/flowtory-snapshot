import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { LogActions, LogStream } from "@/components/workspace/log-stream";
import { TaskMarkdown } from "@/components/workspace/task-editor";

function parseStructured(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value : [value];
  } catch {
    const lines = text.trim().split("\n");
    if (lines.length < 2) return null;
    try {
      return lines.filter((line) => line.trim()).map((line) => JSON.parse(line));
    } catch {
      return null;
    }
  }
}
function messageText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const item = value as Record<string, unknown>;
  for (const key of ["text", "output", "result", "message"])
    if (typeof item[key] === "string") return item[key];
  for (const key of ["item", "message", "delta"]) {
    const text = messageText(item[key]);
    if (text) return text;
  }
  if (Array.isArray(item.content))
    return item.content.map(messageText).filter(Boolean).join("\n\n");
  return "";
}
const markdownStyle =
  "space-y-3 break-words text-sm leading-7 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_p]:my-3 [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-secondary [&_pre]:p-4 [&_pre]:whitespace-pre [&_code]:font-mono [&_a]:text-accent-label [&_a]:underline [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_table]:block [&_table]:overflow-auto [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_img]:max-w-full";
export function ContentViewer({ content, kind = "" }: { content: string; kind?: string }) {
  const { t } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mode, setMode] = useState("auto");
  const [limit, setLimit] = useState(100);
  const structured = useMemo(() => parseStructured(content), [content]);
  const markdown =
    mode === "markdown" ||
    (mode === "auto" &&
      !structured &&
      (["report", "delivery"].includes(kind) || /^\s{0,3}(#{1,6} |[-*] |```|> )/m.test(content)));
  if (["runtime", "process-log"].includes(kind))
    return (
      <div className="flex h-[min(65dvh,640px)] min-h-[300px] min-w-0 flex-col">
        <div className="flex h-[30px] shrink-0 items-center border-b border-border px-[14px]">
          <LogActions
            content={content}
            searchOpen={searchOpen}
            onSearch={() => setSearchOpen(!searchOpen)}
          />
        </div>
        <LogStream
          content={content}
          searchOpen={searchOpen}
          onSearchClose={() => setSearchOpen(false)}
        />
      </div>
    );
  return (
    <div className="min-w-0 p-5">
      <div className="sticky top-0 z-10 mb-4 flex items-center gap-3 bg-card py-2">
        <NativeSelect
          aria-label={t("app.viewer.format")}
          value={mode}
          onChange={(event) => setMode(event.target.value)}
        >
          <option value="auto">{t("app.viewer.auto")}</option>
          <option value="markdown">Markdown</option>
          <option value="raw">{t("app.viewer.raw")}</option>
        </NativeSelect>
      </div>
      {mode === "raw" ? (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6">{content}</pre>
      ) : markdown ? (
        <div className={markdownStyle}>
          <TaskMarkdown value={content} />
        </div>
      ) : structured ? (
        <div className="space-y-3">
          {structured.slice(0, limit).map((entry, index) => {
            const text = messageText(entry);
            const type =
              entry && typeof entry === "object" ? (entry as Record<string, unknown>).type : null;
            return (
              <article key={String(index)} className="min-w-0 rounded-md border p-4">
                <div className="mb-2 font-mono text-xs text-muted-foreground">
                  {index + 1}
                  {typeof type === "string" ? ` · ${type}` : ""}
                </div>
                {text && (
                  <div className={markdownStyle}>
                    <TaskMarkdown value={text} />
                  </div>
                )}
                {text ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      {t("app.viewer.raw")}
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs">
                      {JSON.stringify(entry, null, 2)}
                    </pre>
                  </details>
                ) : (
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6">
                    {JSON.stringify(entry, null, 2)}
                  </pre>
                )}
              </article>
            );
          })}
          {structured.length > limit && (
            <Button onClick={() => setLimit(limit + 100)}>
              {t("app.viewer.more", { count: structured.length - limit })}
            </Button>
          )}
        </div>
      ) : (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6">{content}</pre>
      )}
    </div>
  );
}
