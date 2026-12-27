// Page/module copy uses semantic i18n keypaths; user-authored contracts and run evidence remain unchanged.
import { X } from "lucide-react";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { displayValue } from "@/i18n";
import { cn } from "@/lib/utils";
/** Render pill with localized page/module copy. */
export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: string }) {
  return (
    <Badge
      className={cn(
        "group/workspace-pill inline-flex items-center gap-[4px] min-h-[20px] rounded-[4px] border-0 bg-accent px-[6px] py-[3px] font-mono text-[9.5px] leading-[13px] text-muted-foreground whitespace-nowrap align-middle [&_>_i]:size-[4px] [&_>_i]:bg-current [&_>_i]:rounded-full",
        tone === "pass" && "bg-pass-tint text-success-foreground",
        tone === "fail" && "bg-fail-tint text-destructive-foreground",
        ["review", "gate", "awaiting_approval"].includes(tone) &&
          "bg-review-tint text-warning-foreground",
        ["accent", "skill"].includes(tone) && "bg-accent-tint text-accent-label",
        ["running", "starting", "tool", "mcp"].includes(tone) && "bg-info-tint text-info",
        tone,
      )}
    >
      {children}
    </Badge>
  );
}
/** Render verdict with localized page/module copy. */
export function Verdict({ value }: { value: string }) {
  const { t } = useTranslation();

  return (
    <Pill tone={value}>
      <i />
      {displayValue(value, t)}
    </Pill>
  );
}
/** Render panel with localized page/module copy. */
export function Panel({
  title,
  meta,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={
        "group/workspace-panel min-w-0 overflow-hidden rounded-[12px] border border-border bg-card [&_+_[class~='group/workspace-panel']]:mt-[18px] [&_>_[class~='group/workspace-inline-note']]:m-[9px_15px_14px] [&_>_[class~='group/workspace-inline-note']]:border-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:p-[0_20px_13px_28px] [&_ul]:text-[11px] [&_ul]:leading-[20px] [&_ul]:text-subtle-foreground [&_>_[class~='group/workspace-primary'][class~='group/workspace-full']]:mx-[15px] [&_>_[class~='group/workspace-primary'][class~='group/workspace-full']]:mb-[15px] [&_>_[class~='group/workspace-primary'][class~='group/workspace-full']]:w-[calc(100%-30px)] [&[data-slot=card]]:block [&[data-slot=card]]:gap-0 [&[data-slot=card]]:p-0 [&[data-slot=card]]:shadow-none " +
        className
      }
    >
      {(title || meta || action) && (
        <div
          className={
            "group/workspace-panel-head flex min-h-[36px] min-w-0 flex-wrap items-center gap-[9px] px-[14px] py-[10px] [&_>_h2]:shrink-0 [&_>_h2]:text-[12.5px] [&_>_h2]:font-semibold [&_>_h2]:leading-[15px] [&_>_[class~='group/workspace-micro']]:text-[9.5px]"
          }
        >
          <h2>{title}</h2>
          {meta && (
            <span
              className={
                "group/workspace-micro font-mono text-[9.5px] font-normal leading-[13px] text-muted-foreground"
              }
            >
              {meta}
            </span>
          )}
          <div
            className={
              "group/workspace-panel-action ml-auto flex min-w-0 items-center gap-[12px] max-[1200px]:[&_>_[class~='group/workspace-micro']]:hidden"
            }
          >
            {action}
          </div>
        </div>
      )}
      {children}
    </Card>
  );
}
/** Render empty with localized page/module copy. */
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="group/workspace-empty text-center p-[65px_24px] flex items-center flex-col gap-[15px] [&_h2]:text-[17px] [&_p]:max-w-[390px] [&_p]:text-muted-foreground [&_p]:text-[12px]">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
/** Render modal with localized page/module copy. */
export function Modal({
  title,
  onClose,
  children,
  drawer = false,
  design,
  wide = false,
  compact = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  drawer?: boolean;
  wide?: boolean;
  compact?: boolean;
  design?: "preferences" | "shortcuts" | "session" | "project" | "project-removal";
}) {
  const { t } = useTranslation();
  const returnFocus = useRef(document.activeElement);
  const [drawerWidth, setDrawerWidth] = useState(640);
  const resizing = useRef(false);
  const resize = (width: number) =>
    setDrawerWidth(Math.max(320, Math.min(window.innerWidth, width)));

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        style={drawer ? ({ "--drawer-width": `${drawerWidth}px` } as CSSProperties) : undefined}
        className={
          "group/workspace-modal p-[0] [border:1px_solid_var(--line-strong)] rounded-[13px] bg-card text-foreground w-[690px] max-w-[calc(100vw_-_36px)] [max-height:88vh] [box-shadow:0_30px_100px_var(--shadow)] [&::backdrop]:[background:var(--shadow)] [&::backdrop]:[backdrop-filter:blur(3px)] [&_[class~='group/workspace-error']]:mt-[16px] max-[760px]:max-w-[calc(100vw_-_24px)] max-[760px]:rounded-[10px] [&[data-slot=dialog-content]]:block [&[data-slot=dialog-content]]:overflow-auto [&[data-slot=dialog-content]]:gap-[0] [&_[data-slot=dialog-title]]:text-[14px] [&_[data-slot=dialog-title]]:leading-[1.5] [&[data-slot=dialog-content]_>_[class~='group/workspace-dialog-body']]:min-w-0 " +
          (compact
            ? " [&[data-slot=dialog-content]]:w-[484px] [&[data-slot=dialog-content]]:max-w-[calc(100vw_-_24px)] [&_[class~='group/workspace-modal-head']]:px-[20px] [&_[class~='group/workspace-modal-content']]:p-[20px] [&_label]:block [&_label]:text-[11.5px] [&_label_input]:mt-[6px] [&_[class~='group/workspace-form-actions']_button]:h-[36px] "
            : "") +
          (wide
            ? " [&[data-slot=dialog-content]]:w-[900px] [&[data-slot=dialog-content]]:max-w-[calc(100vw_-_36px)] [&_[class~='group/workspace-modal-head']]:h-[56px] [&_[class~='group/workspace-modal-head']]:px-[18px] [&_[data-slot=dialog-title]]:text-[15px] "
            : "") +
          (drawer
            ? "group/workspace-drawer m-[0_0_0_auto] [&[data-slot=dialog-content]]:max-w-[100vw] w-[var(--drawer-width)] [&[data-slot=dialog-content]]:overflow-hidden h-[100dvh] [max-height:100dvh] rounded-[0] [border-block:0] [border-right:0] max-[760px]:w-full max-[760px]:max-w-[100%] max-[760px]:rounded-[0] [&[data-slot=dialog-content]]:left-[auto] [&[data-slot=dialog-content]]:right-[0] [&[data-slot=dialog-content]]:top-[0] [&[data-slot=dialog-content]]:translate-x-0 [&[data-slot=dialog-content]]:translate-y-0 [&[data-slot=dialog-content]]:[transform:none]"
            : "") +
          (design
            ? " rounded-[14px] bg-secondary [box-shadow:0_18px_52px_var(--shadow)] [&_button]:leading-[1.2] [&[data-slot=dialog-content]]:max-w-[calc(100vw-24px)] " +
              (design === "preferences"
                ? "w-[860px]"
                : design === "shortcuts"
                  ? "w-[680px]"
                  : design === "project-removal"
                    ? "[&[data-slot=dialog-content]]:w-[420px] [box-shadow:0_14px_36px_var(--shadow)]"
                    : design === "project"
                      ? "[&[data-slot=dialog-content]]:w-[560px]"
                      : "w-[400px]")
            : "")
        }
        overlayClassName={design ? "bg-[var(--overlay)]" : undefined}
        showCloseButton={!design}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = returnFocus.current;
          if (target instanceof HTMLElement && target.isConnected) target.focus();
        }}
      >
        {drawer && (
          <button
            type="button"
            aria-label={t("app.viewer.resize")}
            className="absolute inset-y-0 left-0 z-20 w-2 touch-none cursor-col-resize border-0 bg-transparent hover:bg-primary/30 focus-visible:bg-primary/30 focus-visible:outline-none max-[760px]:hidden"
            onPointerDown={(event) => {
              event.preventDefault();
              resizing.current = true;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (resizing.current) resize(window.innerWidth - event.clientX);
            }}
            onPointerUp={(event) => {
              resizing.current = false;
              event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onLostPointerCapture={() => {
              resizing.current = false;
            }}
            onKeyDown={(event) => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                resize(
                  event.key === "Home"
                    ? 320
                    : event.key === "End"
                      ? window.innerWidth
                      : drawerWidth + (event.key === "ArrowLeft" ? 40 : -40),
                );
              }
            }}
          />
        )}
        <div className={"group/workspace-dialog-body" + (drawer ? " h-full overflow-auto" : "")}>
          {design ? (
            <DialogTitle className="sr-only">{title}</DialogTitle>
          ) : (
            <div className="group/workspace-modal-head flex items-center justify-between p-[18px_22px] [border-bottom:1px_solid_var(--line)] sticky top-[0] bg-card z-[1] [&_h2]:text-[14px] [&_h2]:font-medium max-[760px]:p-[16px_18px] max-[760px]:[&_h2]:text-[12px] max-[760px]:[&_h2]:max-w-[90%] max-[760px]:[&_h2]:[overflow-wrap:anywhere]">
              <DialogTitle>{title}</DialogTitle>
              <Button
                variant="workspaceIcon"
                aria-label={t("common.dialog.closeDialog")}
                onClick={onClose}
              >
                <X size={17} />
              </Button>
            </div>
          )}
          <DialogDescription className="sr-only">
            {t("common.dialog.configureThisOperationChangesApplyOnlyAfterSavingOr")}
          </DialogDescription>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
/** Render save file with localized page/module copy. */
export function saveFile(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
