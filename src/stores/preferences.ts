import { z } from "zod";
import { create } from "zustand";
import { type PersistStorage, persist } from "zustand/middleware";
import { ClientPreferences } from "@/shared/preferences.mts";

export const PREFERENCES_KEY = "flowtory.ui.preferences.v1";
const Preferences = ClientPreferences;
type Preferences = z.infer<typeof Preferences>;
const Envelope = z.object({ state: Preferences, version: z.literal(1) }).strict();
type LocalStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
interface PreferenceState extends Preferences {
  initialized: boolean;
  setTheme: (theme: Preferences["theme"]) => void;
  setCollapsed: (collapsed: boolean) => void;
  initializePreferences: (legacyServerDefaults: Preferences) => void;
}
function read(storage: LocalStorage | undefined, key: string) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function readEnvelope(storage: LocalStorage | undefined) {
  try {
    return Envelope.safeParse(JSON.parse(read(storage, PREFERENCES_KEY) || "null"));
  } catch {
    return Envelope.safeParse(null);
  }
}
function browserStorage(): LocalStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
/** Only two validated preferences are persisted. Transient state, project data and credentials cannot hydrate here. */
export function createPreferencesStore(storage: LocalStorage | undefined = browserStorage()) {
  const persisted = readEnvelope(storage);
  const legacyTheme = read(storage, "flowtory.theme");
  let legacyCollapsed: boolean | undefined;
  try {
    const legacy = JSON.parse(read(storage, "flowtory.studio.v2") || "null");
    if (typeof legacy?.collapsed === "boolean") legacyCollapsed = legacy.collapsed;
  } catch {
    /* Preserve malformed legacy data for recovery without blocking preferences. */
  }
  const theme = legacyTheme === "dark" || legacyTheme === "light" ? legacyTheme : undefined;
  const safeStorage: PersistStorage<Preferences> = {
    getItem: () => {
      const value = readEnvelope(storage);
      return value.success ? value.data : null;
    },
    setItem: (key, value) => {
      try {
        storage?.setItem(
          key,
          JSON.stringify({ state: Preferences.parse(value.state), version: 1 }),
        );
      } catch {
        /* Preferences remain usable when browser storage is unavailable or full. */
      }
    },
    removeItem: (key) => {
      try {
        storage?.removeItem(key);
      } catch {
        /* No storage available. */
      }
    },
  };
  return create<PreferenceState>()(
    persist(
      (set, get) => ({
        theme: theme ?? "system",
        collapsed: legacyCollapsed ?? false,
        initialized: persisted.success,
        setTheme: (value) => set({ theme: value, initialized: true }),
        setCollapsed: (value) => set({ collapsed: value, initialized: true }),
        initializePreferences: (defaults) => {
          if (get().initialized) return;
          const parsed = Preferences.parse(defaults);
          set({
            theme: theme ?? "system",
            collapsed: legacyCollapsed ?? parsed.collapsed,
            initialized: true,
          });
        },
      }),
      {
        name: PREFERENCES_KEY,
        version: 1,
        storage: safeStorage,
        partialize: ({ theme, collapsed }) => ({ theme, collapsed }),
        merge: (value, current) => {
          const parsed = Preferences.safeParse(value);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}
export const usePreferencesStore = createPreferencesStore();
