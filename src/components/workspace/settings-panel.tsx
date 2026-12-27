import {
  Bell,
  Cpu,
  CreditCard,
  GitBranch,
  Languages,
  LogOut,
  Monitor,
  Palette,
  ShieldCheck,
  User,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Profile } from "@/components/workspace/profile";
import type { Store } from "@/lib/workflow-model";
import { AppearancePreferences } from "@/shared/preferences.mts";
import { useAppearanceStore } from "@/stores/appearance";
import { usePreferencesStore } from "@/stores/preferences";

const categories = [
  { id: "profile", icon: User },
  { id: "appearance", icon: Palette },
  { id: "language", icon: Languages },
  { id: "notifications", icon: Bell, disabled: true },
  { id: "approvals", icon: ShieldCheck, disabled: true },
  { id: "runtime", icon: Cpu, disabled: true },
  { id: "repos", icon: GitBranch, disabled: true },
  { id: "account", icon: CreditCard, disabled: true },
];
function ThemePreview({ light }: { light: boolean }) {
  return (
    <div
      className={`flex h-[64px] shrink-0 overflow-hidden rounded-[6px] border ${light ? "border-[#e3e5dc] bg-[#ecede7]" : "border-[#25272e] bg-[#0b0b0d]"}`}
      aria-hidden="true"
    >
      <div
        className={`flex w-[26px] shrink-0 flex-col gap-[4px] border-r px-[5px] py-[6px] ${light ? "border-[#e3e5dc] bg-[#f4f5ef]" : "border-[#25272e] bg-[#111216]"}`}
      >
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={`h-[3px] rounded-sm ${i === 1 ? "bg-[#b7e85c]" : light ? "bg-[#cbd0c2]" : "bg-[#454a56]"}`}
          />
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-[5px] px-[9px] py-[8px]">
        <div className="flex h-[9px] items-center gap-[5px]">
          <span
            className={`h-[3px] w-[46px] rounded-sm ${light ? "bg-[#cbd0c2]" : "bg-[#454a56]"}`}
          />
          <span className="ml-auto h-[5px] w-[14px] rounded-sm bg-[#b7e85c]" />
        </div>
        <div
          className={`flex h-[33px] flex-col gap-[5px] rounded border p-[7px] ${light ? "border-[#e3e5dc] bg-[#fdfdfa]" : "border-[#25272e] bg-[#17181d]"}`}
        >
          <span className={`h-[3px] w-3/4 ${light ? "bg-[#cbd0c2]" : "bg-[#454a56]"}`} />
          <span className={`h-[3px] w-1/2 ${light ? "bg-[#cbd0c2]" : "bg-[#454a56]"}`} />
        </div>
      </div>
    </div>
  );
}
export function SettingsPanel({
  profile,
  onProfileSave,
  onClose,
  onSignOut,
}: {
  profile: Store["profile"];
  onProfileSave: (profile: Store["profile"]) => void;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState("appearance");
  const theme = usePreferencesStore((state) => state.theme);
  const setTheme = usePreferencesStore((state) => state.setTheme);
  const saved = useAppearanceStore();
  const [draft, setDraft] = useState(() =>
    AppearancePreferences.parse({
      density: saved.density,
      showProjectTree: saved.showProjectTree,
      reduceMotion: saved.reduceMotion,
      monoNumerals: saved.monoNumerals,
    }),
  );
  function commit() {
    saved.save(draft);
    onClose();
  }
  const sectionLabel = (key: string) => (
    <h3 className="pb-[8px] font-mono text-[8.5px] leading-[11px] tracking-[0.7px] text-muted-foreground">
      {t(`app.designSettings.${key}`)}
    </h3>
  );
  return (
    <div
      data-testid="preferences-design"
      className="grid h-[580px] grid-cols-[208px_minmax(0,1fr)] max-[600px]:h-auto max-[600px]:grid-cols-1"
    >
      <nav
        aria-label={t("app.settings.settings")}
        className="flex flex-col gap-[2px] border-r border-border bg-card px-[12px] py-[18px] max-[600px]:border-r-0 max-[600px]:border-b"
      >
        <p className="px-[10px] pb-[8px] font-mono text-[8.5px] leading-[11px] tracking-[0.7px] text-muted-foreground">
          {t("app.designSettings.settingsLabel")}
        </p>
        <div className="flex flex-col gap-[2px] max-[600px]:flex-row max-[600px]:flex-wrap">
          {categories.map(({ id, icon: Icon, disabled }) => (
            <Button
              key={id}
              disabled={disabled}
              title={disabled ? t("app.designSettings.unavailable") : undefined}
              onClick={() => setCategory(id)}
              aria-current={category === id ? "page" : undefined}
              className={`h-[25px] justify-start gap-[9px] rounded-[6px] border-0 px-[10px] py-[6px] text-[11px] font-normal shadow-none ${category === id ? "bg-accent-tint-soft text-accent-text" : "bg-transparent text-subtle-foreground"}`}
            >
              <Icon className="size-[13px]" />
              {t(`app.designSettings.categories.${id}`)}
              {category === id && <span className="ml-auto h-[10px] w-[2px] bg-primary" />}
            </Button>
          ))}
        </div>
        <Button
          onClick={onSignOut}
          className="mt-auto h-[25px] justify-start gap-[9px] rounded-[6px] [border:0] border-t border-border bg-transparent px-[10px] py-[6px] text-[11px] font-normal text-destructive-foreground shadow-none max-[600px]:mt-2"
        >
          <LogOut size={13} />
          {t("app.shell.signOut")}
        </Button>
      </nav>
      <div className="min-w-0 overflow-auto px-[24px] py-[22px]">
        {category === "profile" ? (
          <>
            <header className="flex items-center justify-between">
              <h2 className="text-[19px] leading-[23px] font-semibold">
                {t("app.settings.profile")}
              </h2>
              <Button onClick={onClose}>{t("app.designSettings.close")}</Button>
            </header>
            <Profile profile={profile} onSave={onProfileSave} />
          </>
        ) : category === "language" ? (
          <div className="flex h-full flex-col gap-[20px]">
            <header>
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] leading-[23px] font-semibold">
                  {t("app.designSettings.categories.language")}
                </h2>
                <span className="font-mono text-[8.5px] text-muted-foreground">
                  {t("app.designSettings.esc")}
                </span>
              </div>
              <p className="mt-[4px] text-[11.5px] leading-[1.45] text-subtle-foreground">
                {t("app.designSettings.languageDescription")}
              </p>
            </header>
            <label className="m-0 flex flex-col gap-[8px] text-[11.5px]">
              {t("app.shell.language")}
              <NativeSelect
                aria-label={t("app.shell.language")}
                value={i18n.resolvedLanguage === "zh-CN" ? "zh-CN" : "en"}
                onChange={(event) => void i18n.changeLanguage(event.target.value)}
              >
                <option value="zh-CN">中文</option>
                <option value="en">English</option>
              </NativeSelect>
            </label>
            <footer className="mt-auto flex justify-end border-t border-border pt-[16px]">
              <Button
                variant="primary"
                className="h-[30px] px-[14px] text-[11px]"
                onClick={onClose}
              >
                {t("app.designSettings.done")}
              </Button>
            </footer>
          </div>
        ) : (
          <div className="flex flex-col gap-[20px]">
            <header>
              <div className="flex items-center justify-between gap-[10px]">
                <h2 className="text-[19px] leading-[23px] font-semibold tracking-[-0.2px]">
                  {t("app.designSettings.categories.appearance")}
                </h2>
                <span className="font-mono text-[8.5px] text-muted-foreground">
                  {t("app.designSettings.esc")}
                </span>
              </div>
              <p className="mt-[4px] text-[11.5px] leading-[1.45] text-subtle-foreground">
                {t("app.designSettings.appearanceSubtitle")}
              </p>
            </header>
            <div className="grid grid-cols-3 gap-[12px] max-[600px]:grid-cols-1">
              {(["dark", "light", "system"] as const).map((value) => (
                <Button
                  key={value}
                  role="radio"
                  aria-checked={theme === value}
                  aria-label={t(`app.designSettings.${value}`)}
                  onClick={() => setTheme(value)}
                  className={`h-[107px] min-w-0 flex-col items-stretch gap-[9px] rounded-[10px] border bg-card px-[10px] py-[9px] font-normal shadow-none ${theme === value ? "border-accent-text" : "border-input"}`}
                >
                  {value === "system" ? (
                    <div
                      className="grid h-[64px] shrink-0 grid-cols-2 overflow-hidden rounded-[6px]"
                      aria-hidden="true"
                    >
                      <ThemePreview light={false} />
                      <ThemePreview light />
                    </div>
                  ) : (
                    <ThemePreview light={value === "light"} />
                  )}
                  <span className="flex items-center gap-[8px] text-[11.5px]">
                    <span
                      className={`size-[12px] rounded-full border ${theme === value ? "border-accent-text bg-accent-text ring-2 ring-secondary ring-inset" : "border-input"}`}
                    />
                    {t(`app.designSettings.${value}`)}
                    <span className="ml-auto font-mono text-[8.5px] text-muted-foreground">
                      {value === "system" ? (
                        <Monitor className="size-[12px]" />
                      ) : value === "light" ? (
                        "⌘ ⇧ L"
                      ) : null}
                    </span>
                  </span>
                </Button>
              ))}
            </div>
            {sectionLabel("themeLabel")}
            <fieldset
              aria-label={t("app.designSettings.densityLabel")}
              className="flex h-[34px] gap-[3px] rounded-[8px] border border-input bg-card p-[3px]"
            >
              {(["compact", "comfortable", "airy"] as const).map((density) => (
                <Button
                  key={density}
                  aria-pressed={draft.density === density}
                  onClick={() => setDraft({ ...draft, density })}
                  className={`h-auto min-w-0 flex-1 rounded-[6px] border-0 px-1 text-[11px] font-normal shadow-none ${draft.density === density ? "border border-border bg-secondary text-foreground" : "bg-transparent text-muted-foreground"}`}
                >
                  {t(`app.designSettings.${density}`)}
                </Button>
              ))}
            </fieldset>
            {sectionLabel("densityLabel")}
            <div>
              {(["showProjectTree", "reduceMotion", "monoNumerals"] as const).map((key) => (
                <label
                  key={key}
                  className="m-0 flex h-[36px] items-center gap-[10px] border-b border-border text-[11.5px] font-normal text-foreground"
                >
                  <span>{t(`app.designSettings.${key}`)}</span>
                  <span className="ml-auto font-mono text-[8.5px] text-muted-foreground">
                    {t(`app.designSettings.${draft[key] ? "on" : "off"}`)}
                  </span>
                  <Switch
                    aria-label={t(`app.designSettings.${key}`)}
                    checked={draft[key]}
                    onCheckedChange={(checked) => setDraft({ ...draft, [key]: checked })}
                    className="[&[data-slot=switch]]:h-[18px] [&[data-slot=switch]]:w-[30px] [&[data-slot=switch]]:justify-start [&_[data-slot=switch-thumb]]:translate-x-0 [&[data-state=checked]_[data-slot=switch-thumb]]:translate-x-[12px] border-0 p-[2px] [&_[data-slot=switch-thumb]]:size-[14px] [&_[data-slot=switch-thumb]]:bg-muted-foreground [&[data-state=checked]_[data-slot=switch-thumb]]:bg-primary-foreground"
                  />
                </label>
              ))}
            </div>
            {sectionLabel("interfaceLabel")}
            <footer className="flex flex-wrap items-center justify-between gap-[12px] border-t border-border pt-[16px]">
              <Button
                variant="ghost"
                className="h-auto [border:0] p-0 font-mono text-[9.5px] text-muted-foreground"
                onClick={() => {
                  setDraft(AppearancePreferences.parse({}));
                  setTheme("system");
                }}
              >
                {t("app.designSettings.reset")}
              </Button>
              <div className="flex gap-[8px]">
                <Button className="h-[30px] rounded-[7px] px-[13px] text-[11px]" onClick={onClose}>
                  {t("app.shell.cancel")}
                </Button>
                <Button
                  variant="primary"
                  className="h-[30px] rounded-[7px] px-[14px] text-[11px]"
                  onClick={() => {
                    void commit();
                  }}
                >
                  {t("app.designSettings.done")}
                </Button>
              </div>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
}
