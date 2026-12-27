import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { displayValue } from "@/i18n";
import type { ProjectStatus } from "@/lib/project-status";

const tones: Record<ProjectStatus, string> = {
  idle: "bg-muted-foreground",
  unknown: "bg-muted-foreground",
  awaiting_approval: "bg-warning",
  review: "bg-warning",
  running: "bg-info",
  queued: "bg-info",
  cancelling: "bg-info",
  pass: "bg-success",
  fail: "bg-destructive",
  failed: "bg-destructive",
  interrupted: "bg-destructive",
  cancelled: "bg-muted-foreground",
  finished: "bg-muted-foreground",
};
export function ProjectStatusBadge({ status, id }: { status: ProjectStatus; id: string }) {
  const { t } = useTranslation();
  const label =
    status === "idle" || status === "unknown"
      ? t(`app.projectStatus.${status}`)
      : displayValue(status, t);
  return (
    <Badge
      id={id}
      data-project-status={status}
      title={t("app.projectStatus.hint", { status: label })}
      role="img"
      aria-label={t("app.projectStatus.hint", { status: label })}
      className={`inline-block size-[5px] min-h-0 shrink-0 rounded-full border-0 p-0 ${tones[status]}`}
    />
  );
}
