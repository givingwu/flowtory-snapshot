import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** Removing a registration never removes repository files or immutable run history. */
export function RemoveProjectDialog({
  name,
  folders,
  finishedRuns,
  onCancel,
  onConfirm,
}: {
  name: string;
  folders: number;
  finishedRuns: number;
  onCancel: () => void;
  onConfirm: () => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  return (
    <div data-testid="remove-project-design" className="flex flex-col gap-[13px] p-[20px]">
      <header className="flex items-center gap-[11px]">
        <div className="grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-fail-tint-3 text-fail-ink">
          <Trash2 className="size-[15px]" />
        </div>
        <div className="min-w-0">
          <h2 className="break-words text-[16px] leading-[1.3] font-semibold">
            {t("app.shell.removeProjectTitle", { name })}
          </h2>
          <p className="mt-[2px] text-[9.5px] leading-[1.3] text-muted-foreground">
            {t("app.shell.removeProjectSubtitle")}
          </p>
        </div>
      </header>
      <p className="text-[11.5px] leading-[1.5] text-subtle-foreground">
        {t("app.shell.removeProjectBody", { folders, count: finishedRuns })}
      </p>
      {error && (
        <p role="alert" className="text-[11.5px] text-destructive-foreground">
          {error}
        </p>
      )}
      <footer className="flex justify-end gap-[8px]">
        <Button
          autoFocus
          className="h-[32px] rounded-[7px] bg-secondary px-[13px] text-[11.5px]"
          disabled={pending}
          onClick={onCancel}
        >
          {t("app.shell.cancel")}
        </Button>
        <Button
          variant="workspaceDanger"
          className="h-[32px] rounded-[7px] border px-[14px] text-[11.5px] font-semibold"
          disabled={pending}
          onClick={async () => {
            if (submitting.current) return;
            submitting.current = true;
            setPending(true);
            setError("");
            try {
              if (!(await onConfirm())) setError(t("app.shell.projectRemovalFailed"));
            } catch (error) {
              setError((error as Error).message);
            } finally {
              submitting.current = false;
              setPending(false);
            }
          }}
        >
          {t("app.shell.removeProject")}
        </Button>
      </footer>
    </div>
  );
}
