import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Guard = { dirty: boolean; bypass: { current: boolean } };
const DraftContext = createContext<((id: string, guard: Guard | null) => void) | null>(null);

/** One router blocker coordinates all editors; drafts never retry or resume operations. */
export function DraftGuardProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const guards = useRef(new Map<string, Guard>());
  const register = useCallback((id: string, guard: Guard | null) => {
    if (guard) guards.current.set(id, guard);
    else guards.current.delete(id);
  }, []);
  const isDirty = useCallback(
    () => [...guards.current.values()].some((g) => g.dirty && !g.bypass.current),
    [],
  );
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && isDirty(),
  );
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => {
      if (!isDirty()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [isDirty]);
  return (
    <DraftContext.Provider value={register}>
      {children}
      <Dialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("common.web.unsavedTitle")}</DialogTitle>
            <DialogDescription>{t("common.web.unsavedDescription")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => blocker.state === "blocked" && blocker.reset()}>
              {t("common.web.stay")}
            </Button>
            <Button
              variant="primary"
              onClick={() => blocker.state === "blocked" && blocker.proceed()}
            >
              {t("common.web.leave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DraftContext.Provider>
  );
}

export function useDraftRegistry() {
  return useContext(DraftContext);
}

export function DraftNotice({
  restored,
  unavailable,
  onDiscard,
}: {
  restored: boolean;
  unavailable: boolean;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  if (!restored && !unavailable) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-border bg-secondary p-3 text-xs text-subtle-foreground"
    >
      <span>{t(unavailable ? "common.web.draftUnavailable" : "common.web.draftRestored")}</span>
      {restored && <Button onClick={onDiscard}>{t("common.web.discardDraft")}</Button>}
    </div>
  );
}
