import { type ReactNode, useEffect } from "react";
import { useAppearanceStore } from "@/stores/appearance";
import { usePreferencesStore } from "@/stores/preferences";

/** Follow OS changes only while System is selected; persist the preference, not the resolved color. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const appearance = useAppearanceStore();
  useEffect(() => {
    document.documentElement.dataset.density = appearance.density;
    document.documentElement.dataset.reduceMotion = String(appearance.reduceMotion);
    document.documentElement.dataset.monoNumerals = String(appearance.monoNumerals);
  }, [appearance.density, appearance.reduceMotion, appearance.monoNumerals]);
  const theme = usePreferencesStore((state) => state.theme);
  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (system.matches ? "dark" : "light") : theme;
      document.querySelectorAll("link[data-theme-icon]").forEach((icon) => {
        const href = icon.getAttribute(`data-${resolved}-href`);
        if (href) icon.setAttribute("href", href);
      });
      document.documentElement.dataset.theme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "dark" ? "#0b0b0d" : "#f8fafc");
      document.documentElement.classList.toggle("dark", resolved === "dark");
    };
    apply();
    if (theme !== "system") return;
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [theme]);
  return children;
}
