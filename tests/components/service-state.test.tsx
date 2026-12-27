import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n";
import { useServiceState } from "@/hooks/use-service-state";
import { loadStore } from "@/lib/workflow-model";
import defaults from "@/shared/default-studio.json";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});
function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
it("hydrates from SQLite state and serializes optimistic writes with consecutive CAS revisions", async () => {
  const revisions: number[] = [];
  let revision = 7;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/session") return Response.json({ token: "fixture" });
      if (init?.method === "POST") {
        const data = JSON.parse(String(init.body));
        revisions.push(data.expectedRevision);
        expect(data.expectedRevision).toBe(revision);
        return Response.json({ revision: ++revision });
      }
      return Response.json({ value: structuredClone(defaults), revision });
    }),
  );
  const { result } = renderHook(() => useServiceState(), { wrapper });
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.setStore((s) => ({ ...s, collapsed: true }));
    await result.current.setStore((s) => ({ ...s, profile: { ...s.profile, name: "Local test" } }));
  });
  expect(revisions).toEqual([7, 8]);
  expect(result.current.store.collapsed).toBe(true);
  expect(result.current.store.profile.name).toBe("Local test");
  expect(result.current.persistenceError).toBe("");
});
it("surfaces stale revision errors and blocks later writes until reconciliation", async () => {
  let writes = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/session") return Response.json({ token: "fixture" });
      if (init?.method === "POST") {
        writes++;
        return Response.json({ error: "Configuration revision conflict" }, { status: 409 });
      }
      return Response.json({ value: structuredClone(defaults), revision: 1 });
    }),
  );
  const { result } = renderHook(() => useServiceState(), { wrapper });
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.setStore((s) => ({ ...s, collapsed: true }));
  });
  expect(result.current.persistenceError).toContain("revision conflict");
  await act(async () => {
    await result.current.setStore((s) => ({ ...s, collapsed: false }));
  });
  expect(writes).toBe(1);
});
it("keeps malformed legacy browser data intact while allowing service hydration", () => {
  localStorage.setItem("flowtory.studio.v2", "{invalid");
  expect(() => loadStore()).not.toThrow();
  expect(localStorage.getItem("flowtory.studio.v2")).toBe("{invalid");
});
