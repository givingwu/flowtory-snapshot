import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import "@/i18n";
import { RemoveProjectDialog } from "@/components/workspace/remove-project-dialog";
import { RemoveSkillDialog, SkillEditorDialog } from "@/components/workspace/skill-dialogs";
import { WorkflowCreate } from "@/components/workspace/workflow-create";
import { WorkflowDelete } from "@/components/workspace/workflow-delete";
import { WorkflowExport } from "@/components/workspace/workflow-export";
import type { WorkspaceContext } from "@/hooks/use-workspace";
import { agents, bugfix } from "@/lib/workflow-model";
import { useWorkspaceUiStore } from "@/stores/workspace-ui";

function context(overrides: Partial<WorkspaceContext> = {}): WorkspaceContext {
  return {
    selected: structuredClone(bugfix),
    store: { flows: [structuredClone(bugfix)], agents },
    fileRef: { current: { click: vi.fn() } },
    createFlow: vi.fn(),
    update: vi.fn().mockResolvedValue(true),
    nav: vi.fn(),
    exportMode: "bundle",
    setExportMode: vi.fn(),
    ...overrides,
  } as WorkspaceContext;
}

it("requires an exact workflow name and keeps unsuccessful removals open", async () => {
  const user = userEvent.setup(),
    update = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    nav = vi.fn();
  const ctx = context({ update, nav });
  useWorkspaceUiStore.getState().setDialog("delete-flow");
  render(<WorkflowDelete context={ctx} />);
  const remove = screen.getByRole("button", { name: /Delete v/ });
  expect(remove).toBeDisabled();
  await user.type(screen.getByRole("textbox"), bugfix.name + " extra");
  expect(remove).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: bugfix.name } });
  await user.click(remove);
  expect(nav).not.toHaveBeenCalled();
  expect(useWorkspaceUiStore.getState().dialog).toBe("delete-flow");
  await user.click(screen.getByRole("button", { name: "Archive", exact: true }));
  await waitFor(() => expect(nav).toHaveBeenCalledWith("workflows"));
  expect(update.mock.calls[1][0].flows[0].archived).toBe(true);
  expect(ctx.store.flows[0].archived).not.toBe(true);
});

it("creates blank or template drafts only after explicit submission", async () => {
  const user = userEvent.setup(),
    createFlow = vi.fn(),
    ctx = context({ createFlow });
  render(<WorkflowCreate context={ctx} />);
  expect(screen.getByRole("button", { name: "Create draft" })).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "New flow" } });
  await user.click(screen.getByRole("button", { name: "Create draft" }));
  expect(createFlow).toHaveBeenCalledWith("New flow", undefined);
  await user.click(screen.getByRole("radio", { name: /template/i }));
  await user.selectOptions(screen.getByRole("combobox"), bugfix.id);
  await user.click(screen.getByRole("button", { name: "Create draft" }));
  expect(createFlow).toHaveBeenLastCalledWith("New flow", bugfix.id);
  await user.click(screen.getByRole("button", { name: /Import .flow/ }));
  expect(ctx.fileRef.current?.click).toHaveBeenCalledOnce();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(useWorkspaceUiStore.getState().dialog).toBe("");
});

function ExportHarness() {
  const [mode, setExportMode] = useState<WorkspaceContext["exportMode"]>("bundle");
  return (
    <WorkflowExport
      context={context({
        exportMode: mode,
        setExportMode,
        store: { ...context().store, agents: [] },
      })}
    />
  );
}
it("blocks a runnable export with missing Bots but allows reference-only review", async () => {
  const user = userEvent.setup();
  render(<ExportHarness />);
  expect(screen.getByRole("button", { name: /Download/ })).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: /Reference.*Bot/i }));
  expect(screen.getByRole("button", { name: /Download/ })).toBeEnabled();
  expect(screen.getByText(/mode: "references"/)).toBeVisible();
  await user.click(screen.getByRole("radio", { name: /Workflow only/i }));
  expect(screen.getByText(/mode: "workflow"/)).toBeVisible();
});

it("validates skill drafts and preserves instructions until an explicit save", async () => {
  const user = userEvent.setup(),
    onSave = vi.fn(),
    onClose = vi.fn();
  const skill = { id: "s", name: "Proof", description: "Old text" };
  render(
    <SkillEditorDialog skill={skill} pending={false} error="" onSave={onSave} onClose={onClose} />,
  );
  const text = screen.getByRole("textbox", { name: "Instructions" });
  await user.clear(text);
  expect(screen.getByRole("button", { name: "Save skill" })).toBeDisabled();
  await user.type(text, "New summary\n\nDetailed evidence");
  const name = screen.getAllByRole("textbox").find((input) => input !== text)!;
  fireEvent.change(name, { target: { value: "Proof updated" } });
  await user.keyboard("{Enter}");
  // Enter only submits from the name input; multiline instructions remain editable.
  fireEvent.keyDown(name, { key: "Enter" });
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "s",
      name: "Proof updated",
      description: "New summary",
      execution: { kind: "instructions", text: "New summary\n\nDetailed evidence\n" },
    }),
  );
  expect(skill).toEqual({ id: "s", name: "Proof", description: "Old text" });
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalled();
});

it("skill removal is explicit and never edits files", async () => {
  const onRemove = vi.fn(),
    onClose = vi.fn();
  render(
    <RemoveSkillDialog
      skill={{ id: "s", name: "Proof", description: "", sourcePath: "/fixture/SKILL.md" }}
      agentName="Agent"
      references={2}
      pending={false}
      error=""
      onClose={onClose}
      onRemove={onRemove}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /Keep skill/ }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onRemove).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: /Remove skill/ }));
  expect(onRemove).toHaveBeenCalledOnce();
});

it("project removal reports persistence errors, prevents duplicate submits and supports retry", async () => {
  const user = userEvent.setup(),
    onCancel = vi.fn();
  let resolve: (value: boolean) => void = () => {};
  const onConfirm = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        }),
    )
    .mockRejectedValueOnce(Error("Database unavailable"))
    .mockResolvedValueOnce(true);
  render(
    <RemoveProjectDialog
      name="Project"
      folders={1}
      finishedRuns={2}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  const remove = screen.getByRole("button", { name: "Remove project", exact: true });
  await user.click(remove);
  expect(remove).toBeDisabled();
  await user.click(remove);
  expect(onConfirm).toHaveBeenCalledOnce();
  resolve(false);
  expect(await screen.findByRole("alert")).toBeVisible();
  await user.click(remove);
  expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
  await user.click(remove);
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
});
