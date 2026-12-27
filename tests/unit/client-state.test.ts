import { describe, expect, it } from "vitest";
import { createPreferencesStore, PREFERENCES_KEY } from "@/stores/preferences";
import { createWorkspaceUiStore } from "@/stores/workspace-ui";

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}
describe("shared client state ownership", () => {
  it("atomically clears navigation overlays while preserving cross-page intent and editor seeds", () => {
    const store = createWorkspaceUiStore();
    const state = store.getState();
    state.setChosenFlow("feature");
    state.setChosenProject("project-a");
    state.setMobile(true);
    state.setAccount(true);
    state.setDialog("delete-flow");
    state.setError("old error");
    state.setDrawer({
      id: "step",
      name: "Step",
      agentId: "agent",
      operation: "analysis",
      description: "",
      produces: "report",
      inputs: [],
      budget: 1,
      gate: false,
      parallel: false,
      conditionMapped: true,
      config: {},
    });
    state.setProjectDraft({
      id: "project-a",
      name: "Project A",
      source: { kind: "local", localPath: "/private/disposable-project" },
    });
    const updates: unknown[] = [];
    const unsubscribe = store.subscribe((s) => updates.push(s));
    state.resetNavigation();
    unsubscribe();
    expect(updates).toHaveLength(1);
    expect(store.getState()).toMatchObject({
      mobile: false,
      account: false,
      dialog: "",
      drawer: null,
      error: "",
      chosenFlow: "feature",
      chosenProject: "project-a",
      projectDraft: { id: "project-a" },
    });
  });
  it("reconciles temporary IDs against service data without copying entities or emitting unchanged selections", () => {
    const store = createWorkspaceUiStore();
    store.getState().setChosenFlow("deleted");
    store.getState().setChosenProject("removed");
    const updates: unknown[] = [];
    const off = store.subscribe((s) => updates.push(s));
    store.getState().reconcileSelections(["current"], ["project-a"]);
    expect(store.getState()).toMatchObject({ chosenFlow: "current", chosenProject: "" });
    expect(updates).toHaveLength(1);
    store.getState().reconcileSelections(["current"], ["project-a"]);
    expect(updates).toHaveLength(1);
    off();
  });
  it("creates independent ephemeral stores and preserves action identities across resets", () => {
    const a = createWorkspaceUiStore(),
      b = createWorkspaceUiStore(),
      action = a.getState().setChosenFlow;
    a.getState().setChosenFlow("private-selection");
    a.getState().setNotice("message");
    expect(b.getState().chosenFlow).toBe("bugfix");
    a.getState().resetTransient();
    expect(a.getState().chosenFlow).toBe("bugfix");
    expect(a.getState().notice).toBe("");
    expect(a.getState().setChosenFlow).toBe(action);
    expect(Object.keys(a.getState())).not.toEqual(
      expect.arrayContaining(["runs", "approvals", "evidence", "projects", "token"]),
    );
  });
});
describe("validated client preferences", () => {
  it("defaults to system independently of server color and preserves that preference on reload", () => {
    const storage = memoryStorage();
    const store = createPreferencesStore(storage);
    expect(store.getState().theme).toBe("system");
    store.getState().initializePreferences({ theme: "dark", collapsed: true });
    expect(store.getState()).toMatchObject({ theme: "system", collapsed: true });
    store.getState().setTheme("light");
    store.getState().setTheme("system");
    expect(createPreferencesStore(storage).getState().theme).toBe("system");
  });

  it("persists only theme and collapsed state, excluding actions and transient or server data", () => {
    const storage = memoryStorage(),
      store = createPreferencesStore(storage);
    store.getState().setTheme("light");
    store.getState().setCollapsed(true);
    expect(JSON.parse(storage.getItem(PREFERENCES_KEY)!)).toEqual({
      state: { theme: "light", collapsed: true },
      version: 1,
    });
    const restored = createPreferencesStore(storage);
    expect(restored.getState()).toMatchObject({
      theme: "light",
      collapsed: true,
      initialized: true,
    });
    restored.getState().initializePreferences({ theme: "dark", collapsed: false });
    expect(restored.getState().theme).toBe("light");
  });
  it("migrates legacy browser preferences without rewriting or importing project records", () => {
    const legacy = JSON.stringify({ collapsed: true, projects: [{ id: "private-project" }] });
    const storage = memoryStorage({ "flowtory.theme": "light", "flowtory.studio.v2": legacy });
    const store = createPreferencesStore(storage);
    store.getState().initializePreferences({ theme: "dark", collapsed: false });
    expect(store.getState()).toMatchObject({ theme: "light", collapsed: true });
    expect(storage.getItem("flowtory.studio.v2")).toBe(legacy);
    expect(storage.getItem("flowtory.theme")).toBe("light");
    expect(storage.getItem(PREFERENCES_KEY)).not.toContain("private-project");
  });
  it.each([
    "{invalid",
    JSON.stringify({ state: { theme: "light", collapsed: "yes" }, version: 1 }),
    JSON.stringify({ state: { theme: "light", collapsed: true, runs: [] }, version: 1 }),
    JSON.stringify({ state: { theme: "light", collapsed: true }, version: 99 }),
  ])("rejects malformed, injected or incompatible persisted state: %s", (raw) => {
    const storage = memoryStorage({ [PREFERENCES_KEY]: raw });
    const store = createPreferencesStore(storage);
    expect(store.getState()).toMatchObject({
      theme: "system",
      collapsed: false,
      initialized: false,
    });
    store.getState().initializePreferences({ theme: "dark", collapsed: true });
    expect(store.getState()).toMatchObject({ theme: "system", collapsed: true, initialized: true });
  });
  it("uses the server collapse default once, while the system default and user theme choice stay local", () => {
    const store = createPreferencesStore(memoryStorage());
    store.getState().initializePreferences({ theme: "light", collapsed: true });
    store.getState().setTheme("dark");
    store.getState().initializePreferences({ theme: "light", collapsed: false });
    expect(store.getState()).toMatchObject({ theme: "dark", collapsed: true });
  });
  it("continues to work when browser storage is unavailable", () => {
    const storage = {
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("full");
      },
      removeItem: () => {
        throw Error("blocked");
      },
    };
    const store = createPreferencesStore(storage);
    expect(() => store.getState().setTheme("light")).not.toThrow();
    expect(store.getState().theme).toBe("light");
  });
});
