import { ArrowDown, ChevronDown, ChevronRight, Copy, Download, Search, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TaskMarkdown } from "@/components/workspace/task-editor";
import {
  downloadLogs,
  type LogRecord,
  logMessage,
  logOffset,
  parseLogRecords,
} from "@/lib/log-stream";
export function LogActions({
  content,
  searchOpen,
  onSearch,
}: {
  content: string;
  searchOpen: boolean;
  onSearch: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="ml-auto flex items-center gap-[3px]">
      <Button
        aria-label={t("app.logs.search")}
        aria-pressed={searchOpen}
        onClick={onSearch}
        className="h-[22px] w-[22px] border-0 bg-transparent p-0 text-muted-foreground"
      >
        <Search size={11} />
      </Button>
      <Button
        aria-label={t("app.logs.download")}
        onClick={() => downloadLogs(content)}
        className="h-[22px] w-[22px] border-0 bg-transparent p-0 text-muted-foreground"
      >
        <Download size={11} />
      </Button>
    </div>
  );
}
export function LogStream({
  content,
  startedAt,
  running = false,
  paused = false,
  searchOpen = false,
  onSearchClose,
  onResume,
  className = "",
}: {
  content: string;
  startedAt?: string;
  running?: boolean;
  paused?: boolean;
  searchOpen?: boolean;
  onSearchClose?: () => void;
  onResume?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const records = useMemo(() => parseLogRecords(content), [content]);
  const frozen = useRef(records);
  if (!paused) frozen.current = records;
  const entries = paused ? frozen.current : records;
  const [filter, setFilter] = useState("all"),
    [raw, setRaw] = useState(false),
    [follow, setFollow] = useState(running),
    [search, setSearch] = useState(""),
    [expanded, setExpanded] = useState<string | null>(null),
    [limit, setLimit] = useState(500),
    [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null),
    positions = useRef<Record<string, number>>({}),
    switching = useRef(false);
  const counts = {
    all: entries.length,
    tools: entries.filter((item) => item.kind === "TOOL").length,
    msgs: entries.filter((item) => item.kind === "AGENT").length,
    warn: entries.filter((item) => ["WARN", "ERROR"].includes(item.kind)).length,
  };
  const matches = entries.filter(
    (item) =>
      (filter === "all" ||
        item.kind === "ERROR" ||
        (filter === "tools" && item.kind === "TOOL") ||
        (filter === "msgs" && item.kind === "AGENT") ||
        (filter === "warn" && item.kind === "WARN")) &&
      (!searchOpen || !search || item.raw.toLowerCase().includes(search.toLowerCase())),
  );
  const visible = matches.slice(-limit),
    hidden = entries.length - matches.length,
    base = startedAt || entries.find((item) => item.at)?.at;
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    if (switching.current) {
      element.scrollTop = positions.current[filter] || 0;
      switching.current = false;
    } else if (running && follow && !paused) element.scrollTop = element.scrollHeight;
  }, [filter, matches.length, running, follow, paused]);
  const jump = () => {
    if (paused) onResume?.();
    setFollow(true);
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  };
  return (
    <section
      aria-label={t("app.logs.stream")}
      data-testid="log-stream"
      className={`flex min-h-0 min-w-0 flex-1 flex-col ${className}`}
    >
      <div
        data-testid="log-toolbar"
        className="flex h-[34px] shrink-0 items-center gap-[6px] border-b border-border px-[14px]"
      >
        {(["all", "tools", "msgs", "warn"] as const).map((value) => (
          <Button
            key={value}
            aria-pressed={filter === value}
            onClick={() => {
              if (viewport.current) positions.current[filter] = viewport.current.scrollTop;
              switching.current = true;
              setFilter(value);
              if (value === "warn")
                setExpanded(
                  entries.find((item) => item.kind === "WARN" || item.kind === "ERROR")?.key ||
                    null,
                );
              setFollow(false);
            }}
            className={`h-[20px] gap-[4px] rounded-[5px] px-[8px] py-0 font-mono text-[8px] ${filter === value ? (value === "warn" ? "border-review-tint-line bg-warn-tint text-warning-foreground" : "border-border bg-accent text-foreground") : "border-transparent bg-transparent text-muted-foreground"}`}
          >
            {t(`app.logs.${value}`)}
            <span className="text-muted-foreground">{counts[value]}</span>
          </Button>
        ))}
        <div className="ml-auto flex gap-[5px]">
          {running && (
            <Button
              aria-pressed={follow && !paused}
              onClick={() => (follow ? setFollow(false) : jump())}
              className={`h-[20px] rounded-[5px] px-[7px] py-0 font-mono text-[7.5px] ${follow && !paused ? "border-primary bg-accent-tint text-accent-text" : "border-border bg-transparent text-muted-foreground"}`}
            >
              FOLLOW
            </Button>
          )}
          <Button
            aria-pressed={raw}
            onClick={() => setRaw(!raw)}
            className={`h-[20px] rounded-[5px] px-[7px] py-0 font-mono text-[7.5px] ${raw ? "border-primary bg-accent-tint text-accent-text" : "border-border bg-transparent text-muted-foreground"}`}
          >
            RAW
          </Button>
        </div>
      </div>
      {searchOpen && (
        <div className="flex shrink-0 items-center gap-[7px] border-b border-border px-[14px] py-[6px]">
          <Search size={11} className="text-muted-foreground" />
          <input
            aria-label={t("app.logs.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="m-0 h-[24px] min-w-0 flex-1 rounded-[4px] border border-input bg-secondary px-[7px] font-mono text-[9px]"
          />
          <Button
            aria-label={t("common.dialog.closeDialog")}
            onClick={onSearchClose}
            className="size-[20px] border-0 bg-transparent p-0"
          >
            <X size={10} />
          </Button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col px-[14px] py-[10px]">
        <div
          ref={viewport}
          data-testid="log-viewport"
          onScroll={() => {
            const el = viewport.current;
            if (!el) return;
            if (el.scrollHeight - el.clientHeight - el.scrollTop > 24) setFollow(false);
          }}
          className="flex min-h-0 flex-1 flex-col gap-px overflow-auto rounded-[8px] border border-border bg-code-bg p-[6px] [scrollbar-gutter:stable]"
        >
          {matches.length > limit && (
            <Button
              className="h-[22px] shrink-0 text-[8px]"
              onClick={() => {
                setFollow(false);
                setLimit(limit + 500);
              }}
            >
              {t("app.logs.earlier", { count: matches.length - limit })}
            </Button>
          )}
          {visible.map((item) =>
            item.lifecycle && !raw ? (
              <div
                key={item.key}
                data-log-kind="STEP"
                className="flex h-[18px] shrink-0 items-center gap-[6px] px-[4px] font-mono text-[7px] uppercase tracking-[0.2px] text-muted-foreground"
              >
                <span className="h-px w-[10px] shrink-0 bg-border" />
                <span className="truncate" title={item.at}>
                  {item.at ? new Date(item.at).toLocaleTimeString([], { hour12: false }) : "—"} ·{" "}
                  {item.type.replaceAll(".", " ")} · {item.summary}
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>
            ) : (
              <div key={item.key} className="shrink-0">
                <Button
                  data-log-kind={item.kind}
                  aria-expanded={expanded === item.key}
                  onClick={() => setExpanded(expanded === item.key ? null : item.key)}
                  title={item.summary}
                  className={`flex w-full min-w-0 items-center gap-[8px] rounded-[4px] border-0 px-[7px] py-0 text-left font-mono text-[8px] font-normal ${raw ? "h-auto min-h-[40px] items-start py-[3px]" : "h-[24px]"} ${item.kind === "ERROR" ? "bg-fail-tint text-destructive-foreground" : item.kind === "WARN" ? "bg-warn-tint text-warning-foreground" : expanded === item.key || (running && !paused && item.key === records.at(-1)?.key) ? "bg-accent-tint-soft text-subtle-foreground" : "bg-transparent text-subtle-foreground hover:bg-secondary"}`}
                >
                  {raw ? (
                    <span
                      data-testid="log-raw-record"
                      className="block min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-[7.5px] leading-[12px]"
                    >
                      {item.raw}
                    </span>
                  ) : (
                    <>
                      <span className="w-[29px] shrink-0 text-[7px] text-muted-foreground">
                        {logOffset(item, base)}
                      </span>
                      <span
                        className={`w-[28px] shrink-0 text-[7px] ${item.kind === "SKILL" ? "text-accent-text" : item.kind === "AGENT" ? "text-info" : item.kind === "ERROR" ? "text-destructive-foreground" : item.kind === "WARN" ? "text-warning-foreground" : "text-muted-foreground"}`}
                      >
                        {item.kind}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.summary}</span>
                      {running && !paused && item.key === records.at(-1)?.key ? (
                        <span className="rounded-[3px] bg-primary px-[4px] text-[6px] text-primary-foreground">
                          LIVE
                        </span>
                      ) : item.duration !== null ? (
                        <span className="shrink-0 text-[7px] text-muted-foreground">
                          {(item.duration / 1000).toFixed(1)}s
                        </span>
                      ) : null}
                      {expanded === item.key ? (
                        <ChevronDown className="size-[8px]" />
                      ) : (
                        <ChevronRight className="size-[8px]" />
                      )}
                    </>
                  )}
                </Button>
                {expanded === item.key && <LogDetails item={item} onError={setError} />}
              </div>
            ),
          )}
          {!matches.length && (
            <p className="p-[12px] text-center text-[9px] text-muted-foreground">
              {t("app.logs.empty")}
            </p>
          )}
          <div className="flex-1" />
          {raw && (
            <p className="px-[7px] py-[6px] font-mono text-[7.5px] text-muted-foreground">
              {t("app.logs.rawNote")}
            </p>
          )}
          {hidden > 0 && (
            <div className="sticky bottom-0 flex h-[26px] shrink-0 items-center justify-between border-t border-border bg-code-bg px-[7px] font-mono text-[7.5px]">
              <span className="text-muted-foreground">
                {t("app.logs.hidden", { count: hidden })}
              </span>
              <Button
                className="h-auto border-0 bg-transparent p-0 text-[7.5px] text-accent-text"
                onClick={() => {
                  switching.current = true;
                  setFilter("all");
                  setSearch("");
                }}
              >
                {t("app.logs.showAll")} →
              </Button>
            </div>
          )}
          {running && (
            <div className="sticky bottom-0 flex min-h-[24px] shrink-0 items-center justify-between gap-[6px] bg-code-bg px-[7px] font-mono text-[7.5px]">
              <span className="text-muted-foreground">
                {paused
                  ? t("app.logs.paused", { count: Math.max(0, records.length - entries.length) })
                  : t("app.logs.latest")}
              </span>
              <Button
                className="h-auto border-0 bg-transparent p-0 text-[7.5px] text-accent-text"
                onClick={jump}
              >
                <ArrowDown size={9} />
                {t("app.logs.jump")}
              </Button>
            </div>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="px-[14px] pb-[6px] text-[9px] text-destructive-foreground">
          {error}
        </p>
      )}
    </section>
  );
}
function LogDetails({ item, onError }: { item: LogRecord; onError: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="my-[3px] space-y-[4px] rounded-[6px] border border-border bg-secondary px-[9px] py-[7px]">
      {item.args !== undefined && (
        <div>
          <h3 className="font-mono text-[7px] uppercase text-muted-foreground">
            {t("app.logs.args")}
          </h3>
          <pre className="max-h-[150px] overflow-auto whitespace-pre-wrap break-words font-mono text-[8px] leading-[13px] text-subtle-foreground">
            {typeof item.args === "string" ? item.args : JSON.stringify(item.args, null, 2)}
          </pre>
        </div>
      )}
      {item.result !== undefined && (
        <div>
          <h3 className="font-mono text-[7px] uppercase text-muted-foreground">
            {t("app.logs.result")}
          </h3>
          <pre className="max-h-[150px] overflow-auto whitespace-pre-wrap break-words font-mono text-[8px] leading-[13px] text-accent-text">
            {typeof item.result === "string" ? item.result : JSON.stringify(item.result, null, 2)}
          </pre>
        </div>
      )}
      {item.kind === "AGENT" && (
        <div className="max-h-[220px] overflow-auto break-words text-[9px] leading-[1.5] text-subtle-foreground [&_h1]:text-[12px] [&_h2]:text-[11px] [&_ul]:list-disc [&_ul]:pl-[15px] [&_pre]:overflow-auto [&_code]:font-mono">
          <TaskMarkdown value={logMessage(item.value) || item.summary} />
        </div>
      )}
      {["WARN", "ERROR"].includes(item.kind) &&
        item.args === undefined &&
        item.result === undefined && (
          <pre className="max-h-[180px] overflow-auto whitespace-pre-wrap break-words font-mono text-[8px] leading-[13px] text-warning-foreground">
            {JSON.stringify(item.value, null, 2)}
          </pre>
        )}
      <details>
        <summary className="cursor-pointer font-mono text-[7px] text-muted-foreground">
          {t("app.logs.json")}
        </summary>
        <pre className="mt-[4px] max-h-[220px] overflow-auto whitespace-pre-wrap break-words font-mono text-[8px] leading-[13px] text-subtle-foreground">
          {JSON.stringify(item.value, null, 2)}
        </pre>
      </details>
      <div className="flex justify-end">
        <Button
          aria-label={t("app.logs.copy")}
          className="h-[14px] w-[14px] border-0 bg-transparent p-0 text-muted-foreground"
          onClick={() =>
            void navigator.clipboard.writeText(item.raw).catch((cause) => onError(cause.message))
          }
        >
          <Copy className="size-[9px]" />
        </Button>
      </div>
    </div>
  );
}
