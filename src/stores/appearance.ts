import { create } from "zustand";
import { AppearancePreferences } from "@/shared/preferences.mts";

const key = "flowtory.appearance.v1";
function initial() {
  try {
    const parsed = AppearancePreferences.safeParse(JSON.parse(localStorage.getItem(key) || "{}"));
    if (parsed.success) return parsed.data;
  } catch {
    /* Use safe defaults when storage is unavailable. */
  }
  return AppearancePreferences.parse({});
}
export const useAppearanceStore = create<
  AppearancePreferences & { save: (value: AppearancePreferences) => void }
>((set) => ({
  ...initial(),
  save: (value) => {
    const parsed = AppearancePreferences.parse(value);
    set(parsed);
    try {
      localStorage.setItem(key, JSON.stringify(parsed));
    } catch {
      /* Remain usable without storage. */
    }
  },
}));
