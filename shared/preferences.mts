import { z } from "zod";

export const ThemePreference = z.enum(["system", "dark", "light"]);
export type ThemePreference = z.infer<typeof ThemePreference>;
export const ClientPreferences = z
  .object({ theme: ThemePreference, collapsed: z.boolean() })
  .strict();

export const AppearancePreferences = z
  .object({
    density: z.enum(["compact", "comfortable", "airy"]).default("comfortable"),
    showProjectTree: z.boolean().default(true),
    reduceMotion: z.boolean().default(false),
    monoNumerals: z.boolean().default(true),
  })
  .strict();
export type AppearancePreferences = z.infer<typeof AppearancePreferences>;
