import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Legacy servers return Zod issues as a JSON message; keep diagnostics out of the main copy. */
function errorKind(
  error: Error,
): "revision" | "compatibility" | "validation" | "connection" | "request" {
  if (error.message === "This workflow revision is immutable; save a new version")
    return "revision";
  if (
    error.name === "TimeoutError" ||
    /failed to fetch|networkerror|load failed/i.test(error.message)
  )
    return "connection";
  try {
    const issues: unknown = JSON.parse(error.message);
    if (
      Array.isArray(issues) &&
      issues.length &&
      issues.every((issue) => typeof issue?.code === "string")
    ) {
      const currentFields = new Set([
        "timeoutMinutes",
        "checks",
        "scope",
        "category",
        "methods",
        "origin",
        "suggestionSlot",
      ]);
      return issues.some(
        (issue) =>
          issue.code === "unrecognized_keys" &&
          Array.isArray(issue.keys) &&
          issue.keys.some((key: string) => currentFields.has(key)),
      )
        ? "compatibility"
        : "validation";
    }
  } catch {
    // Ordinary service messages are still available in the technical disclosure.
  }
  return "request";
}

export function RunRequestError({ error }: { error: Error }) {
  const { t } = useTranslation();
  const kind = errorKind(error);
  return (
    <div
      role="alert"
      className="rounded-[8px] border border-destructive/25 bg-fail-tint p-[12px] text-[11px] leading-[17px] text-foreground"
    >
      <p className="flex items-start gap-[7px] font-medium">
        <TriangleAlert size={14} className="mt-[2px] shrink-0 text-destructive-foreground" />
        {t(`pages.runs.requestError.${kind}.title`)}
      </p>
      <p className="mt-[6px] text-subtle-foreground">{t(`pages.runs.requestError.${kind}.help`)}</p>
      <p className="mt-[6px] text-muted-foreground">{t("pages.runs.requestError.unchanged")}</p>
      <details className="mt-[8px] text-muted-foreground">
        <summary className="cursor-pointer">{t("pages.runs.requestError.details")}</summary>
        <pre className="mt-[7px] max-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-secondary p-[8px] font-mono text-[10px] [overflow-wrap:anywhere]">
          {error.message}
        </pre>
      </details>
    </div>
  );
}
