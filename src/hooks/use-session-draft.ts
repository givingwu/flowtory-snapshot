import { type Dispatch, type SetStateAction, useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import { useDraftRegistry } from "@/components/workspace/draft-guard";
import { DraftEnvelope } from "@/shared/editor-drafts.mts";

/** Tab-local drafts are data only: preview tokens, consent and approvals are never stored. */
export function useSessionDraft<T>(
  key: string,
  initial: T,
  schema: z.ZodType<T>,
  options: { meaningful?: (value: T) => boolean; extraDirty?: boolean; baseline?: string } = {},
) {
  const storageKey = "flowtory.draft.v1." + key;
  const [initialSnapshot] = useState(() => JSON.stringify(initial));
  const [baseline] = useState(() => options.baseline ?? initialSnapshot);
  const [loaded] = useState(() => {
    try {
      const text = sessionStorage.getItem(storageKey);
      const envelope = text ? DraftEnvelope.safeParse(JSON.parse(text)) : null;
      if (envelope?.success && envelope.data.baseline === baseline) {
        const parsed = schema.safeParse(envelope.data.value);
        if (parsed.success) return { value: parsed.data, restored: true, unavailable: false };
      }
      return { value: structuredClone(initial), restored: false, unavailable: false };
    } catch {
      return { value: structuredClone(initial), restored: false, unavailable: true };
    }
  });
  const [draft, setValue] = useState<T>(loaded.value);
  const [restored, setRestored] = useState(loaded.restored);
  const [unavailable, setUnavailable] = useState(loaded.unavailable);
  const bypass = useRef(false);
  const id = useId();
  const register = useDraftRegistry();
  const dirty =
    options.extraDirty ||
    (options.meaningful ? options.meaningful(draft) : JSON.stringify(draft) !== initialSnapshot);
  const setDraft: Dispatch<SetStateAction<T>> = (value) => {
    bypass.current = false;
    setValue(value);
  };
  useEffect(() => {
    register?.(id, { dirty, bypass });
    return () => register?.(id, null);
  }, [register, id, dirty]);
  useEffect(() => {
    try {
      if (dirty && !bypass.current)
        sessionStorage.setItem(storageKey, JSON.stringify({ version: 1, baseline, value: draft }));
      else sessionStorage.removeItem(storageKey);
    } catch {
      setUnavailable(true);
    }
  }, [storageKey, baseline, draft, dirty]);
  function clear() {
    bypass.current = true;
    setRestored(false);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      /* Before-unload protection still works. */
    }
  }
  function discard() {
    clear();
    setValue(JSON.parse(initialSnapshot) as T);
  }
  async function save(action: () => unknown) {
    bypass.current = true;
    try {
      const saved = await action();
      if (saved !== false) clear();
    } finally {
      bypass.current = false;
    }
  }
  return { draft, setDraft, dirty, restored, unavailable, clear, discard, save };
}
