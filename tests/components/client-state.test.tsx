import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { useShallow } from "zustand/react/shallow";
import { createWorkspaceUiStore } from "@/stores/workspace-ui";

type UiStore = ReturnType<typeof createWorkspaceUiStore>;
function Selection({ useStore, onRender }: { useStore: UiStore; onRender: () => void }) {
  const { chosenFlow, chosenProject } = useStore(
    useShallow((s) => ({ chosenFlow: s.chosenFlow, chosenProject: s.chosenProject })),
  );
  onRender();
  return (
    <output>
      {chosenFlow}/{chosenProject}
    </output>
  );
}
function Inspector({ useStore }: { useStore: UiStore }) {
  const open = useStore((s) => s.dialog);
  return <output aria-label="Inspector state">{open}</output>;
}
function Form({ useStore }: { useStore: UiStore }) {
  const [draft, setDraft] = useState("unsaved form");
  const setDialog = useStore((s) => s.setDialog);
  return (
    <>
      <input aria-label="Local draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button type="button" onClick={() => setDialog("inspector")}>
        Open inspector
      </button>
    </>
  );
}
it("selector subscribers do not render for unrelated shell state changes", () => {
  const store = createWorkspaceUiStore(),
    onRender = vi.fn();
  render(<Selection useStore={store} onRender={onRender} />);
  expect(onRender).toHaveBeenCalledTimes(1);
  act(() => {
    store.getState().setAccount(true);
    store.getState().setNotice("unrelated");
  });
  expect(onRender).toHaveBeenCalledTimes(1);
  act(() => store.getState().setChosenProject("project-a"));
  expect(onRender).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent("bugfix/project-a");
});
it("separate pages share UI intent without replacing their local form state", () => {
  const store = createWorkspaceUiStore();
  render(
    <>
      <Form useStore={store} />
      <Inspector useStore={store} />
    </>,
  );
  fireEvent.change(screen.getByLabelText("Local draft"), { target: { value: "my unsaved edit" } });
  fireEvent.click(screen.getByRole("button", { name: "Open inspector" }));
  expect(screen.getByLabelText("Inspector state")).toHaveTextContent("inspector");
  expect(screen.getByLabelText("Local draft")).toHaveValue("my unsaved edit");
  expect(store.getState()).not.toHaveProperty("draft");
});
