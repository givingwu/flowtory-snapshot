import { DetourRecord } from "@/shared/detours.mts";
import type { RunDetail } from "@/types";

export function recordedDetours(detail?: RunDetail | null) {
  const records = new Map<
    number,
    ReturnType<typeof DetourRecord.parse> & { at: string; seq?: number }
  >();
  for (const event of detail?.events || []) {
    if (!["detour.started", "detour.completed"].includes(event.type)) continue;
    const result = DetourRecord.safeParse(event.payload);
    if (result.success)
      records.set(result.data.number, { ...result.data, at: event.at, seq: event.seq });
  }
  return [...records.values()];
}
