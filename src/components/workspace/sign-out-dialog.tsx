import { History, KeyRound, LogOut, Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
export function SignOutDialog({
  identity,
  running,
  onCancel,
  onConfirm,
  signedIn,
}: {
  identity: string;
  running: number;
  onCancel: () => void;
  onConfirm: () => void;
  signedIn: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div data-testid="sign-out-design" className="space-y-[14px] p-[20px]">
      <header className="flex items-center gap-[11px]">
        <div className="grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-fail-tint-3 text-fail-ink">
          <LogOut size={16} />
        </div>
        <div>
          <h2 className="text-[17px] leading-[21px] font-semibold tracking-[-0.1px]">
            {signedIn ? t("app.designSettings.signOutTitle") : t("app.shell.useLocalProfile")}
          </h2>
          <p className="mt-[2px] font-mono text-[9.5px] leading-[13px] text-muted-foreground">
            {identity}
          </p>
        </div>
      </header>
      <p className="text-[11.5px] leading-[1.5] text-subtle-foreground">
        {t("app.designSettings.signOutBody")}
      </p>
      <div className="space-y-[7px] rounded-lg border border-border bg-card px-[12px] py-[11px] text-[10.5px] leading-[13px] text-subtle-foreground">
        <p className="flex items-center gap-[8px]">
          <Server size={12} />
          {t("app.designSettings.runningFact", { count: running })}
        </p>
        <p className="flex items-center gap-[8px]">
          <KeyRound size={12} />
          {t("app.designSettings.approvalsFact")}
        </p>
        <p className="flex items-center gap-[8px]">
          <History size={12} />
          {t("app.designSettings.logFact")}
        </p>
      </div>
      <footer className="flex justify-end gap-[8px] pt-[2px]">
        <Button className="h-[34px] rounded-[7px] px-[14px] text-[11.5px]" onClick={onCancel}>
          {t("app.designSettings.staySignedIn")}
        </Button>
        <Button
          className="h-[34px] gap-[6px] rounded-[7px] border-fail-btn-line bg-fail-btn px-[14px] text-[11.5px] text-fail-ink"
          onClick={onConfirm}
        >
          <LogOut className="size-[13px]" />
          {signedIn ? t("app.shell.signOut") : t("app.shell.useLocalProfile")}
        </Button>
      </footer>
    </div>
  );
}
