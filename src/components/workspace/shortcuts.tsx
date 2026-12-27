import { Command } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
export const shortcuts = [
  { id: "home", code: "Digit1", keys: ["⌘", "1"], group: "navigation" },
  { id: "workflows", code: "Digit2", keys: ["⌘", "2"], group: "navigation" },
  { id: "runs", code: "Digit3", keys: ["⌘", "3"], group: "navigation" },
  { id: "roles", code: "Digit4", keys: ["⌘", "4"], group: "navigation" },
  {
    id: "palette",
    code: "KeyP",
    shift: true,
    keys: ["⌘", "⇧", "P"],
    group: "navigation",
    unavailable: true,
  },
  {
    id: "search",
    code: "KeyF",
    shift: true,
    keys: ["⌘", "⇧", "F"],
    group: "navigation",
    unavailable: true,
  },
  { id: "newRun", code: "Enter", keys: ["⌘", "↵"], group: "runs" },
  { id: "approve", code: "KeyA", keys: ["⌘", "⇧", "A"], shift: true, group: "runs" },
  { id: "stop", code: "Period", keys: ["⌘", "."], group: "runs" },
  { id: "retry", code: "KeyR", keys: ["⌘", "R"], group: "runs", unavailable: true },
  { id: "diff", code: "KeyD", keys: ["⌘", "D"], group: "runs" },
  { id: "save", code: "KeyS", keys: ["⌘", "S"], group: "editor" },
  { id: "undo", code: "KeyZ", keys: ["⌘", "Z"], group: "editor", unavailable: true },
  {
    id: "redo",
    code: "KeyZ",
    keys: ["⇧", "⌘", "Z"],
    shift: true,
    group: "editor",
    unavailable: true,
  },
  { id: "add", code: "KeyN", keys: ["⌘", "N"], group: "editor" },
  { id: "delete", code: "Backspace", keys: ["⌫"], group: "editor" },
  {
    id: "shortcuts",
    code: "KeyK",
    nextCode: "KeyS",
    keys: ["⌘", "K"],
    thenKeys: ["⌘", "S"],
    group: "global",
  },
  { id: "sidebar", code: "KeyB", keys: ["⌘", "B"], group: "global" },
  { id: "theme", code: "KeyL", keys: ["⌘", "⇧", "L"], shift: true, group: "global" },
  { id: "signOut", code: "KeyQ", keys: ["⌘", "⇧", "Q"], shift: true, group: "global" },
] as const;
function displayKey(key: string) {
  if (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)) return key;
  return (
    ({ "⌘": "Ctrl", "⇧": "Shift", "⌫": "Backspace", "↵": "Enter" } as Record<string, string>)[
      key
    ] || key
  );
}
export function ShortcutKeyCaps({ id }: { id: (typeof shortcuts)[number]["id"] }) {
  const shortcut = shortcuts.find((item) => item.id === id)!;
  return (
    <span className="inline-flex items-center gap-[7px]">
      <KeyCaps keys={shortcut.keys} />
      {"thenKeys" in shortcut && <KeyCaps keys={shortcut.thenKeys} />}
    </span>
  );
}
export function KeyCaps({ keys }: { keys: readonly string[] }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-[3px]">
      {keys.map((key) => (
        <kbd
          key={key}
          className="flex h-[17px] items-center justify-center rounded-[4px] border border-input bg-card px-[5px] font-mono text-[8.5px] font-normal text-subtle-foreground"
        >
          {displayKey(key)}
        </kbd>
      ))}
    </span>
  );
}
export function Shortcuts({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div data-testid="shortcuts-design" className="space-y-[16px] p-[22px]">
      <header className="flex items-center gap-[12px]">
        <div className="grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-accent-tint text-accent-text">
          <Command size={17} />
        </div>
        <div>
          <h2 className="text-[19px] leading-[23px] font-semibold tracking-[-0.2px]">
            {t("app.settings.shortcuts")}
          </h2>
          <p className="mt-[3px] text-[11.5px] leading-[1.45] text-subtle-foreground">
            {t("app.designSettings.shortcutSubtitle")}
          </p>
        </div>
      </header>
      <div className="grid grid-cols-2 gap-[30px] max-[600px]:grid-cols-1 max-[600px]:gap-[18px]">
        {[
          ["navigation", "runs"],
          ["editor", "global"],
        ].map((groups) => (
          <div key={groups[0]} className="space-y-[18px]">
            {groups.map((group) => (
              <section key={group}>
                <h3 className="pb-[6px] font-mono text-[8.5px] tracking-[0.7px] text-muted-foreground">
                  {t(`app.designSettings.groups.${group}`)}
                </h3>
                <dl className="space-y-[2px]">
                  {shortcuts
                    .filter((shortcut) => shortcut.group === group)
                    .map((shortcut) => (
                      <div
                        key={shortcut.id}
                        aria-disabled={"unavailable" in shortcut}
                        title={
                          "unavailable" in shortcut
                            ? t("app.designSettings.unavailable")
                            : undefined
                        }
                        className={`flex h-[26px] items-center justify-between gap-[8px] ${"unavailable" in shortcut ? "opacity-50" : ""}`}
                      >
                        <dt className="text-[11.5px] text-subtle-foreground">
                          {t(`app.designSettings.actions.${shortcut.id}`)}
                        </dt>
                        <dd>
                          <ShortcutKeyCaps id={shortcut.id} />
                        </dd>
                      </div>
                    ))}
                </dl>
              </section>
            ))}
          </div>
        ))}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-[12px] border-t border-border pt-[13px]">
        <span className="font-mono text-[8.5px] text-muted-foreground">
          {t("app.designSettings.shortcutFooter", {
            shortcut: `${displayKey("⌘")} K ${displayKey("⌘")} S`,
          })}
        </span>
        <Button className="h-[30px] rounded-[7px] px-3 text-[11px]" onClick={onClose}>
          {t("app.designSettings.close")}
        </Button>
      </footer>
    </div>
  );
}
