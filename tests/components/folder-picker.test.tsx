import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import "@/i18n";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { ProjectEditor } from "@/routes/projects/_components/editor";
import { FolderPicker } from "@/routes/projects/_components/folder-picker";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const root = {
  roots: [{ name: "/allowed", path: "/allowed" }],
  path: "/allowed",
  parent: null,
  directories: [{ name: "child", path: "/allowed/child" }],
  truncated: false,
};
const child = { ...root, path: "/allowed/child", parent: "/allowed", directories: [] };

test("browse, parent, canonical confirmation and cancel preserve editor path", async () => {
  vi.mocked(api).mockImplementation(async (_url, input) =>
    (input as { path?: string }).path === child.path ? child : root,
  );
  const user = userEvent.setup();
  const save = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectEditor
        project={{
          id: "test",
          name: "Test",
          source: { kind: "local", localPath: "/allowed" },
        }}
        onSave={save}
      />
    </QueryClientProvider>,
  );
  const path = screen.getByLabelText("Local folder · absolute path");
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  await user.click(await screen.findByRole("button", { name: "child", exact: true }));
  expect(await screen.findByText("No subfolders")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Parent folder" }));
  await user.click(await screen.findByRole("button", { name: "child", exact: true }));
  await user.click(screen.getByRole("button", { name: "Cancel", exact: true }));
  expect(path).toHaveValue("/allowed");
  expect(screen.getByRole("button", { name: "Choose folder" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  await user.click(await screen.findByRole("button", { name: "child", exact: true }));
  await user.click(screen.getByRole("button", { name: "Use this folder" }));
  await waitFor(() => expect(path).toHaveValue(child.path));
  await user.click(screen.getByRole("button", { name: "Save project" }));
  expect(save.mock.calls[0][0].source.localPath).toBe(child.path);
});

test.each(["Escape", "Close", "Cancel"])("dismissal by %s never selects", async (method) => {
  vi.mocked(api).mockResolvedValue(root);
  const user = userEvent.setup();
  const select = vi.fn();
  render(<FolderPicker value="" onSelect={select} />);
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  await screen.findByRole("button", { name: "child", exact: true });
  if (method === "Escape") await user.keyboard("{Escape}");
  else await user.click(screen.getByRole("button", { name: method, exact: true }));
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Choose folder" })).toHaveFocus();
});

test("errors disable confirmation and allow returning to roots", async () => {
  vi.mocked(api).mockRejectedValueOnce(Error("OUTSIDE_ROOT")).mockResolvedValue(root);
  const user = userEvent.setup();
  render(<FolderPicker value="/outside" onSelect={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("outside");
  expect(screen.getByRole("button", { name: "Use this folder" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Browse roots", exact: true }));
  expect(await screen.findByRole("button", { name: "child", exact: true })).toBeVisible();
});

test("late responses after closing and reopening are discarded", async () => {
  let finish: (value: unknown) => void = () => {};
  vi.mocked(api)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(child);
  const user = userEvent.setup();
  render(<FolderPicker value="" onSelect={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  expect(await screen.findByText("No subfolders")).toBeVisible();
  finish(root);
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "child", exact: true })).not.toBeInTheDocument(),
  );
});

test("remote repository fields remain editable without a folder picker", async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectEditor
        project={{
          id: "remote",
          name: "Remote",
          source: {
            kind: "remote",
            provider: "github",
            remoteUrl: "https://example.invalid/repo.git",
            defaultRef: "HEAD",
          },
        }}
        onSave={save}
      />
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("button", { name: "Choose folder" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save project" }));
  expect(save.mock.calls[0][0].source.remoteUrl).toBe("https://example.invalid/repo.git");
});

test("nested dialog traps keyboard focus and returns it to the picker trigger", async () => {
  vi.mocked(api).mockResolvedValue(root);
  const user = userEvent.setup();
  render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Project</DialogTitle>
        <FolderPicker value="" onSelect={vi.fn()} />
      </DialogContent>
    </Dialog>,
  );
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  const picker = await screen.findByRole("dialog", { name: "Choose folder" });
  await screen.findByRole("button", { name: "child", exact: true });
  for (let i = 0; i < 12; i++) {
    await user.tab();
    expect(picker).toContainElement(document.activeElement as HTMLElement);
  }
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: "Project" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Choose folder" })).toHaveFocus();
});

test("confirmation revalidates and does not select a vanished directory", async () => {
  vi.mocked(api).mockResolvedValueOnce(root).mockRejectedValueOnce(Error("UNAVAILABLE"));
  const select = vi.fn();
  const user = userEvent.setup();
  render(<FolderPicker value="/allowed" onSelect={select} />);
  await user.click(screen.getByRole("button", { name: "Choose folder" }));
  await screen.findByRole("button", { name: "child", exact: true });
  await user.click(screen.getByRole("button", { name: "Use this folder" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
  expect(select).not.toHaveBeenCalled();
  expect(vi.mocked(api).mock.calls[1][1]).toEqual({ path: "/allowed" });
});
