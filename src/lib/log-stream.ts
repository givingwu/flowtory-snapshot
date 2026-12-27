export type LogKind = "STEP" | "AGENT" | "TOOL" | "SKILL" | "WARN" | "ERROR" | "LOG";
export type LogRecord = {
  key: string;
  value: unknown;
  raw: string;
  kind: LogKind;
  type: string;
  at: string;
  timestamp: number | null;
  summary: string;
  duration: number | null;
  args: unknown;
  result: unknown;
  lifecycle: boolean;
};
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export function logMessage(value: unknown): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const item = object(value);
  for (const key of ["text", "output", "result", "message", "delta", "content"]) {
    if (typeof item[key] === "string") return item[key] as string;
  }
  for (const key of ["item", "message", "delta"]) {
    const text = logMessage(item[key]);
    if (text) return text;
  }
  if (Array.isArray(item.content)) return item.content.map(logMessage).filter(Boolean).join("\n");
  return "";
}
export function parseLogRecords(content: string): LogRecord[] {
  let values: { value: unknown; raw: string }[];
  try {
    const parsed: unknown = JSON.parse(content);
    values = (Array.isArray(parsed) ? parsed : [parsed]).map((value) => ({
      value,
      raw: !Array.isArray(parsed) && !content.includes("\n") ? content : JSON.stringify(value),
    }));
  } catch {
    values = content
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((raw) => {
        try {
          return { value: JSON.parse(raw), raw };
        } catch {
          return { value: raw, raw };
        }
      });
  }
  return values.map(({ value, raw }, index) => {
    const item = object(value),
      payload = object(item.payload),
      nested = object(item.item);
    const type = String(item.type || item.event || nested.type || ""),
      status = String(item.level || payload.level || item.status || payload.status || "");
    const kind: LogKind = /error|fatal|failed|failure/i.test(`${type} ${status}`)
      ? "ERROR"
      : /warn|stale/i.test(`${type} ${status}`)
        ? "WARN"
        : /^(step|run)\./.test(type)
          ? "STEP"
          : /skill/i.test(type)
            ? "SKILL"
            : /tool|command|mcp|capability/.test(`${type} ${nested.type || ""}`)
              ? "TOOL"
              : /agent|message|assistant|reasoning|delta/.test(`${type} ${nested.type || ""}`)
                ? "AGENT"
                : "LOG";
    const at =
      typeof item.at === "string"
        ? item.at
        : typeof item.timestamp === "string"
          ? item.timestamp
          : typeof item.time === "string"
            ? item.time
            : "";
    const stamp = Date.parse(at),
      duration = item.durationMs ?? payload.durationMs;
    const args =
      item.args ??
      item.arguments ??
      payload.args ??
      payload.arguments ??
      payload.argv ??
      nested.arguments;
    const result =
      item.result ?? payload.result ?? payload.output ?? payload.stdout ?? nested.output;
    const name = String(item.name || payload.name || payload.tool || nested.name || "");
    const message = logMessage(value) || logMessage(payload) || type || raw;
    return {
      key: `${index}-${item.seq || item.id || ""}`,
      value,
      raw,
      kind,
      type,
      at,
      timestamp: Number.isFinite(stamp) ? stamp : null,
      summary:
        (name && message !== name ? `${name} · ` : "") +
        message.replace(/\u001b\[[0-9;]*m/g, "").replace(/\s+/g, " "),
      duration: typeof duration === "number" ? duration : null,
      args,
      result,
      lifecycle: /^(step|run)\.(started|completed|finished|succeeded|cancelled|interrupted)$/.test(
        type,
      ),
    };
  });
}
export function logOffset(record: LogRecord, startedAt?: string) {
  const began = Date.parse(startedAt || "");
  if (record.timestamp === null || !Number.isFinite(began)) return "—";
  const seconds = Math.max(0, (record.timestamp - began) / 1000);
  return `+${seconds < 60 ? `${seconds.toFixed(1)}s` : `${Math.floor(seconds / 60)}m${String(Math.floor(seconds % 60)).padStart(2, "0")}`}`;
}
export function downloadLogs(content: string, name = "events.jsonl") {
  const records = parseLogRecords(content),
    url = URL.createObjectURL(
      new Blob([records.map((item) => item.raw).join("\n")], { type: "application/x-ndjson" }),
    );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
