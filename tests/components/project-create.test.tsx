import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import "@/i18n";
import { api } from "@/lib/api";
import { NewProject } from "@/routes/projects/_components/create";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const folder = {
  path: "/repo",
  name: "repo",
  displayPath: "~/repo",
  gitRoot: "/repo",
  branch: "main",
  hasCommit: true,
  baseCommit: "a".repeat(40),
  dirty: false,
  existingProject: null,
};
const project = { id: "new", name: "", source: { kind: "local" as const, localPath: "" } };
function show(overrides = {}) {
  const props = {
    project,
    projects: [
      {
        ...project,
        id: "recent",
        name: "Recent",
        source: { kind: "local" as const, localPath: "/recent" },
      },
    ],
    onSave: vi.fn().mockResolvedValue(true),
    onClose: vi.fn(),
    onOpenExisting: vi.fn(),
    onRemote: vi.fn(),
    ...overrides,
  };
  render(<NewProject {...props} />);
  return props;
}
test("folder is the first input, then actual metadata supplies the name and enforced defaults", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockResolvedValue(folder);
  const props = show();
  expect(screen.queryByRole("textbox", { name: "Project name" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add project", exact: true })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "/recent", exact: true }));
  const name = await screen.findByRole("textbox", { name: "Project name" });
  expect(name).toHaveValue("repo");
  expect(name).toHaveFocus();
  expect(screen.getByText("main", { exact: true })).toBeVisible();
  await user.clear(name);
  await user.type(name, "Renamed");
  await user.click(screen.getByRole("button", { name: "Add project", exact: true }));
  await waitFor(() =>
    expect(props.onSave).toHaveBeenCalledWith({
      ...project,
      name: "Renamed",
      source: { kind: "local", localPath: "/repo" },
      runDefaults: { dirtyPolicy: "refuse" },
    }),
  );
});
test("duplicate folder opens the owning project and never saves another project", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockResolvedValue({
    ...folder,
    existingProject: { id: "owner", name: "Existing" },
  });
  const props = show();
  await user.click(screen.getByRole("button", { name: "/recent", exact: true }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already belongs");
  await user.click(screen.getByRole("button", { name: "Open Existing", exact: true }));
  expect(props.onOpenExisting).toHaveBeenCalledWith("owner");
  expect(props.onSave).not.toHaveBeenCalled();
});
test("non Git folders are context only", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockResolvedValue({
    ...folder,
    gitRoot: null,
    branch: null,
    hasCommit: false,
    baseCommit: null,
  });
  show();
  await user.click(screen.getByRole("button", { name: "/recent", exact: true }));
  expect(await screen.findByText(/Not a git repository/)).toBeVisible();
  expect(screen.queryByText("TARGET REPO")).not.toBeInTheDocument();
});

test("unreadable folders show an error and never enable creation", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockRejectedValue(Error("Folder cannot be read"));
  show();
  await user.click(screen.getByRole("button", { name: "/recent", exact: true }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Folder cannot be read");
  expect(screen.getByRole("button", { name: "Add project", exact: true })).toBeDisabled();
});
