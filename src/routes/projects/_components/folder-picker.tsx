import { type ReactElement, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { BrowseFoldersResult, FolderErrorResult, type FolderListing } from "@/shared/folders.mts";

export function FolderPicker({
  value,
  onSelect,
  trigger,
}: {
  value: string;
  onSelect: (path: string) => void;
  trigger?: ReactElement;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [listing, setListing] = useState<FolderListing>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ sequence: number; controller?: AbortController }>({ sequence: 0 });
  const key = (name: string) => t("pages.projects.picker." + name);

  function invalidate() {
    request.current.sequence++;
    request.current.controller?.abort();
  }
  useEffect(() => () => invalidate(), []);

  async function browse(path?: string, confirm = false) {
    invalidate();
    const sequence = request.current.sequence;
    const controller = new AbortController();
    request.current.controller = controller;
    setBusy(true);
    setError("");
    try {
      const result = BrowseFoldersResult.parse(
        await api<unknown>("/api/folders/browse", path ? { path } : {}, controller.signal),
      );
      if (sequence !== request.current.sequence) return;
      if (confirm) {
        onSelect(result.path);
        changeOpen(false);
      } else setListing(result);
    } catch (e) {
      if (sequence !== request.current.sequence) return;
      const parsed = FolderErrorResult.safeParse({
        error: e instanceof Error ? e.message : "",
      });
      setError(key(parsed.success ? parsed.data.error : "UNAVAILABLE"));
    } finally {
      if (sequence === request.current.sequence) setBusy(false);
    }
  }

  function changeOpen(next: boolean) {
    invalidate();
    setOpen(next);
    setListing(undefined);
    setError("");
    setBusy(false);
    if (next) void browse(value || undefined);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button type="button" variant="outline">
            {key("choose")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="text-foreground">
        <DialogTitle>{key("choose")}</DialogTitle>
        <DialogDescription>{key("description")}</DialogDescription>
        <fieldset className="flex min-w-0 flex-wrap gap-2" aria-label={key("roots")}>
          {listing?.roots.map((root) => (
            <Button
              type="button"
              variant="outline"
              key={root.path}
              onClick={() => void browse(root.path)}
            >
              {root.name}
            </Button>
          ))}
          {!listing && !busy && (
            <Button type="button" onClick={() => void browse()}>
              {key("roots")}
            </Button>
          )}
        </fieldset>
        <p className="break-all text-sm" aria-live="polite">
          {listing?.path}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !listing?.parent}
          onClick={() => void browse(listing?.parent ?? undefined)}
        >
          {key("parent")}
        </Button>
        {busy && <p role="status">{key("loading")}</p>}
        {error && (
          <p role="alert" className="text-destructive-foreground">
            {error}
          </p>
        )}
        <div
          className="max-h-64 overflow-auto rounded-md border border-border p-2"
          aria-busy={busy}
        >
          {!busy && !error && listing?.directories.length === 0 && (
            <p className="text-muted-foreground">{key("empty")}</p>
          )}
          {!busy &&
            !error &&
            listing?.directories.map((entry) => (
              <Button
                type="button"
                variant="ghost"
                className="w-full justify-start"
                key={entry.name}
                onClick={() => void browse(entry.path)}
              >
                {entry.name}
              </Button>
            ))}
        </div>
        {listing?.truncated && <p className="text-sm text-muted-foreground">{key("truncated")}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
            {key("cancel")}
          </Button>
          <Button
            type="button"
            disabled={busy || !!error || !listing}
            onClick={() => void browse(listing?.path, true)}
          >
            {key("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
