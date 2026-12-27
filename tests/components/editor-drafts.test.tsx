import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { createMemoryRouter, Link } from "react-router";
import { RouterProvider } from "react-router/dom";
import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import "@/i18n";
import { AgentTokens } from "@/components/workspace/agent-tokens";
import { DraftGuardProvider, DraftNotice } from "@/components/workspace/draft-guard";
import { useProjectUpdates } from "@/hooks/use-project-updates";
import { useSessionDraft } from "@/hooks/use-session-draft";
import type { RunRow } from "@/lib/run-types";

const schema = z.object({ task: z.string() });
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("restores only matching validated drafts; unsuccessful saves retain recovery data", async () => {
  const key = "flowtory.draft.v1.test";
  const initial = { task: "base" };
  sessionStorage.setItem(
    key,
    JSON.stringify({ version: 1, baseline: JSON.stringify(initial), value: { task: "retained" } }),
  );
  const { result, unmount } = renderHook(() => useSessionDraft("test", initial, schema));
  expect(result.current.restored).toBe(true);
  expect(result.current.draft.task).toBe("retained");
  await act(() => result.current.save(async () => false));
  expect(sessionStorage.getItem(key)).toContain("retained");
  await act(() => result.current.save(async () => true));
  expect(sessionStorage.getItem(key)).toBeNull();
  act(() => result.current.setDraft({ task: "next" }));
  expect(sessionStorage.getItem(key)).toContain("next");
  act(() => result.current.discard());
  expect(result.current.draft).toEqual(initial);
  expect(sessionStorage.getItem(key)).toBeNull();
  unmount();
  sessionStorage.setItem(
    key,
    JSON.stringify({ version: 1, baseline: "different", value: { task: "stale" } }),
  );
  const changed = renderHook(() => useSessionDraft("test", initial, schema));
  expect(changed.result.current.restored).toBe(false);
  expect(changed.result.current.draft).toEqual(initial);
});

it("survives unavailable browser storage and distinguishes unread authoritative updates", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("Storage denied");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("Storage denied");
  });
  const draft = renderHook(() =>
    useSessionDraft("test", { task: "base" }, schema, { meaningful: (value) => !!value.task }),
  );
  expect(draft.result.current.unavailable).toBe(true);
  act(() => draft.result.current.clear());
  const row = { id: "r", project: "p", state: "running", verdict: "review" } as RunRow;
  const updates = renderHook(
    ({ rows, ready, active }: { rows: RunRow[]; ready: boolean; active?: string }) =>
      useProjectUpdates(rows, ready, active),
    { initialProps: { rows: [row], ready: false } },
  );
  updates.rerender({ rows: [row], ready: true });
  expect(updates.result.current.size).toBe(0);
  updates.rerender({
    rows: [{ ...row, endedAt: "2026-01-01T00:00:00Z", state: "finished" }],
    ready: true,
  });
  expect(updates.result.current.has("p")).toBe(true);
  updates.rerender({ rows: [row], ready: true, active: "p" });
  expect(updates.result.current.size).toBe(0);
});

function Guarded() {
  const form = useSessionDraft("guard", { task: "" }, schema);
  return (
    <>
      <input
        aria-label="Draft task"
        value={form.draft.task}
        onChange={(e) => form.setDraft({ task: e.target.value })}
      />
      <Link to="/other">Other page</Link>
      <DraftNotice restored unavailable={false} onDiscard={form.discard} />
    </>
  );
}
it("coordinates navigation and before-unload protection without executing a save", async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <DraftGuardProvider>
          <Guarded />
        </DraftGuardProvider>
      ),
    },
    { path: "/other", element: <p>Destination</p> },
  ]);
  render(<RouterProvider router={router} />);
  await user.type(screen.getByLabelText("Draft task"), "unsaved");
  const unload = new Event("beforeunload", { cancelable: true });
  fireEvent(window, unload);
  expect(unload.defaultPrevented).toBe(true);
  await user.click(screen.getByRole("link", { name: "Other page" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Keep editing" }));
  expect(screen.getByLabelText("Draft task")).toHaveValue("unsaved");
  await user.click(screen.getByRole("link", { name: "Other page" }));
  await user.click(screen.getByRole("button", { name: "Leave page" }));
  expect(await screen.findByText("Destination")).toBeVisible();
});

function Tokens() {
  const [values, onChange] = useState(["read"]);
  return (
    <>
      <AgentTokens label="Tools" values={values} onChange={onChange} />
      <output data-testid="tokens">{JSON.stringify(values)}</output>
    </>
  );
}
it("commits deduplicated tokens explicitly and discards Escape edits", async () => {
  const user = userEvent.setup();
  render(<Tokens />);
  await user.click(screen.getByRole("button", { name: "Add Tools" }));
  await user.type(screen.getByLabelText("Tools"), "read, exec, , test");
  await user.keyboard("{Enter}");
  expect(screen.getByTestId("tokens")).toHaveTextContent('["read","exec","test"]');
  await user.click(screen.getByRole("button", { name: "Remove exec" }));
  await user.click(screen.getByRole("button", { name: "Add Tools" }));
  await user.type(screen.getByLabelText("Tools"), "discard");
  await user.keyboard("{Escape}");
  expect(screen.getByTestId("tokens")).toHaveTextContent('["read","test"]');
  await user.click(screen.getByRole("button", { name: "Add Tools" }));
  await user.type(screen.getByLabelText("Tools"), "write");
  await user.click(screen.getByRole("button", { name: "Add Tools" }));
  await waitFor(() => expect(screen.getByTestId("tokens")).toHaveTextContent("write"));
});
