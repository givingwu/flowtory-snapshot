import { Bold, Code, ImagePlus, Italic, Link2, List, Paperclip } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// Embedded images keep the task self-contained in the immutable run input.
export function TaskEditor({
  id,
  value,
  onChange,
  placeholder,
  variant = "default",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  variant?: "default" | "run";
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const embedded: string[] = [];
  const source = value.replace(
    /data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/g,
    (url) => {
      embedded.push(url);
      return `task-image:${embedded.length}`;
    },
  );
  const expand = (text: string) =>
    text.replace(
      /task-image:(\d+)/g,
      (token, number: string) => embedded[Number(number) - 1] || token,
    );
  const latest = useRef({ source, expand });
  latest.current = { source, expand };
  async function insert(files: File[]) {
    setError("");
    try {
      const images = await Promise.all(
        files.map(
          (file) =>
            new Promise<string>((resolve, reject) => {
              if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 750000) {
                reject(Error(t("app.taskEditor.imageLimit")));
                return;
              }
              const reader = new FileReader();
              reader.onerror = () => reject(Error(t("app.taskEditor.imageLimit")));
              reader.onload = () =>
                resolve(`\n![${file.name.replace(/[[\]\\\n\r]/g, "_")}](${reader.result})\n`);
              reader.readAsDataURL(file);
            }),
        ),
      );
      const current = latest.current;
      const start = textarea.current?.selectionStart ?? current.source.length;
      const end = textarea.current?.selectionEnd ?? start;
      const next = current.expand(
        current.source.slice(0, start) + images.join("") + current.source.slice(end),
      );
      if (next.length > 1400000) throw Error(t("app.taskEditor.imageLimit"));
      onChange(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const run = variant === "run";
  const insertMarkup = (prefix: string, suffix = "") => {
    const start = textarea.current?.selectionStart ?? source.length;
    const end = textarea.current?.selectionEnd ?? start;
    onChange(
      expand(
        source.slice(0, start) + prefix + source.slice(start, end) + suffix + source.slice(end),
      ),
    );
    textarea.current?.focus();
  };
  return (
    <div
      className={
        run
          ? "min-w-0 overflow-hidden rounded-[9px] border border-border bg-secondary"
          : "grid min-w-0 gap-[6px]"
      }
    >
      <div
        className={
          run
            ? "flex items-center gap-[16px] px-[14px] pt-[8px] [&_button]:h-[22px] [&_button]:min-h-0 [&_button]:rounded-none [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-0 [&_button]:pb-[6px] [&_button]:pt-0 [&_button]:text-[11.5px]"
            : "flex flex-wrap items-center gap-[6px] [&_button]:h-[24px] [&_button]:min-h-0 [&_button]:px-[8px] [&_button]:text-[10px]"
        }
      >
        <Button
          className={run && !preview ? "border-b-2! border-b-primary!" : ""}
          aria-pressed={!preview}
          onClick={() => setPreview(false)}
        >
          {run ? t("pages.runs.planUi.write") : t("app.taskEditor.write")}
        </Button>
        <Button
          className={run && preview ? "border-b-2! border-b-primary!" : ""}
          aria-pressed={preview}
          onClick={() => setPreview(true)}
        >
          {t("app.taskEditor.preview")}
        </Button>
        {!run && (
          <Button onClick={() => picker.current?.click()}>{t("app.taskEditor.addImage")}</Button>
        )}
        <span
          className={
            run
              ? "ml-auto text-[9.5px] text-muted-foreground max-[480px]:hidden"
              : "text-xs text-muted-foreground"
          }
        >
          {run ? t("pages.runs.planUi.markdownHint") : t("app.taskEditor.hint")}
        </span>
      </div>
      <Input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        aria-label={t("app.taskEditor.addImage")}
        onChange={(event) => {
          void insert(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
      {preview ? (
        <section
          className={
            "min-h-40 overflow-auto rounded-md border p-4 break-words [&_img]:max-w-full [&_pre]:overflow-auto [&_h1]:text-2xl [&_h2]:text-xl [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6" +
            (run ? " max-h-[320px]" : "")
          }
          aria-label={t("app.taskEditor.preview")}
        >
          <TaskMarkdown value={value} />
        </section>
      ) : (
        <Textarea
          id={id}
          ref={textarea}
          rows={4}
          className={
            run
              ? "m-0 min-h-[115px] max-h-[320px] overflow-y-auto max-[760px]:min-h-[172px] resize-y rounded-none border-0 bg-transparent px-[14px] py-[10px] font-sans text-[12.5px] leading-[19px] shadow-none focus-visible:ring-inset"
              : "mt-0 min-h-[100px] font-mono text-[11px] leading-[18px]"
          }
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={(event) => {
            if (event.dataTransfer.files.length) {
              event.preventDefault();
              void insert(Array.from(event.dataTransfer.files));
            }
          }}
          placeholder={placeholder}
          value={source}
          onChange={(event) => onChange(expand(event.target.value))}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.items)
              .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
              .map((item) => item.getAsFile())
              .filter((file): file is File => !!file);
            if (files.length) {
              event.preventDefault();
              void insert(files);
            }
          }}
        />
      )}
      {run && (
        <div className="flex flex-wrap items-center gap-[8px] border-t border-border px-[14px] py-[7px] text-[10.5px] text-muted-foreground">
          <Button
            variant="workspaceIcon"
            className="size-[18px] min-h-0 shrink-0 p-0"
            aria-label={t("app.taskEditor.addImage")}
            onClick={() => picker.current?.click()}
          >
            <Paperclip size={11} />
          </Button>
          <span className="min-w-0 flex-1 text-[10px]">{t("pages.runs.planUi.pasteHint")}</span>
          <div className="flex items-center gap-[2px]">
            {[
              { Icon: Bold, key: "bold", prefix: "**", suffix: "**" },
              { Icon: Italic, key: "italic", prefix: "_", suffix: "_" },
              { Icon: Link2, key: "link", prefix: "[", suffix: "](https://)" },
              { Icon: Code, key: "code", prefix: "`", suffix: "`" },
              { Icon: List, key: "list", prefix: "\n- ", suffix: "" },
            ].map(({ Icon, key, prefix, suffix }) => (
              <Button
                key={key}
                variant="workspaceIcon"
                className="size-[18px] min-h-0 rounded-[4px] p-0"
                aria-label={t(`pages.runs.planUi.${key}`)}
                onClick={() => insertMarkup(prefix, suffix)}
              >
                <Icon size={11} />
              </Button>
            ))}
            <Button
              variant="workspaceIcon"
              className="size-[18px] min-h-0 p-0"
              aria-label={t("app.taskEditor.addImage")}
              onClick={() => picker.current?.click()}
            >
              <ImagePlus size={11} />
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

export function taskTitle(value: string) {
  return (
    value
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .split("\n")
      .find((line) => line.trim())
      ?.replace(/^#+\s*/, "")
      .slice(0, 180) || "🖼"
  );
}

export function TaskMarkdown({ value }: { value: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      urlTransform={(url) =>
        /^data:image\/(png|jpeg|webp|gif);base64,/.test(url)
          ? url
          : /^(https?:|mailto:|\/|#)/.test(url)
            ? url
            : ""
      }
    >
      {value}
    </Markdown>
  );
}

/** Shared markdown container so plan/review copy keeps one consistent rhythm. */
export const markdownBodyClass =
  "group/workspace-markdown min-w-0 break-words text-[11.5px] leading-[1.75] text-subtle-foreground [&_h1]:text-[16px] [&_h1]:font-semibold [&_h1]:text-foreground [&_h1]:mb-[10px] [&_h2]:text-[14px] [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mt-[14px] [&_h2]:mb-[6px] [&_h3]:text-[12px] [&_h3]:font-semibold [&_h3]:text-foreground [&_h3]:mt-[12px] [&_h3]:mb-[4px] [&_h4]:text-[11.5px] [&_h4]:font-semibold [&_h4]:text-foreground [&_p]:my-[8px] [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-[18px] [&_ul]:my-[8px] [&_ol]:list-decimal [&_ol]:pl-[20px] [&_ol]:my-[8px] [&_li]:my-[3px] [&_li>_ul]:my-[3px] [&_li>_p]:my-[2px] [&_hr]:border-border [&_hr]:my-[12px] [&_pre]:overflow-auto [&_pre]:rounded-[7px] [&_pre]:bg-code-bg [&_pre]:p-[12px] [&_pre]:text-[10px] [&_pre]:leading-[1.7] [&_code]:font-mono [&_code]:[font-size:inherit] [&_:not(pre)>_code]:bg-secondary [&_:not(pre)>_code]:[border:1px_solid_var(--line)] [&_:not(pre)>_code]:rounded-[4px] [&_:not(pre)>_code]:px-[4px] [&_:not(pre)>_code]:py-[1px] [&_:not(pre)>_code]:text-[10.5px] [&_blockquote]:border-l-2 [&_blockquote]:border-info-tint-line [&_blockquote]:bg-info-tint [&_blockquote]:rounded-[0_7px_7px_0] [&_blockquote]:px-[12px] [&_blockquote]:py-[8px] [&_blockquote]:my-[10px] [&_table]:block [&_table]:overflow-auto [&_table]:my-[10px] [&_th]:border-b [&_th]:border-border [&_th]:p-[6px_10px] [&_th]:text-left [&_td]:border-b [&_td]:border-border [&_td]:p-[6px_10px] [&_a]:text-accent-text [&_a]:underline [&_a]:underline-offset-[2px] [&_img]:max-w-full [&_img]:rounded-[7px] [&_:first-child]:mt-[0] [&_:last-child]:mb-[0]";

export function MarkdownBody({ value, className = "" }: { value: string; className?: string }) {
  return (
    <div className={markdownBodyClass + (className ? " " + className : "")}>
      <TaskMarkdown value={value} />
    </div>
  );
}
