import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import "@/i18n";
import { api } from "@/lib/api";
import { RemoteProjectCreate } from "@/routes/projects/_components/remote-create";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const info = {
  url: "https://github.com/team/repo.git",
  host: "github.com",
  repository: "team/repo",
  name: "repo",
  identity: "github.com/team/repo",
  branch: "main",
  branches: ["main"],
  visibility: "private",
  empty: false,
  existingProject: null,
};
function show() {
  const props = { onClose: vi.fn(), onLocal: vi.fn(), onExisting: vi.fn() };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RemoteProjectCreate {...props} />
    </QueryClientProvider>,
  );
  return props;
}
test("metadata autofills fields and clone closes only after background job is accepted", async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path.endsWith("inspect") ? info : { id: "clone-fixture" },
  );
  const props = show();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("REPOSITORY URL"), "github.com/team/repo");
  expect(await screen.findByLabelText("PROJECT NAME")).toHaveValue("repo");
  expect(screen.getByLabelText("BRANCH")).toHaveValue("main");
  expect(props.onClose).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Clone & add" }));
  await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
  expect(vi.mocked(api).mock.calls[1][1]).toMatchObject({
    url: info.url,
    name: "repo",
    branch: "main",
  });
});
test("credentials error preserves URL; duplicate opens existing without cloning", async () => {
  vi.mocked(api).mockRejectedValueOnce(Error("Authentication failed"));
  const props = show();
  const user = userEvent.setup();
  const url = screen.getByLabelText("REPOSITORY URL");
  await user.type(url, "github.com/team/private");
  expect(await screen.findByRole("alert")).toHaveTextContent("Authentication failed");
  expect(url).toHaveValue("github.com/team/private");
  expect(screen.getByRole("button", { name: "Open Git settings" })).toBeEnabled();
  vi.mocked(api).mockResolvedValue({
    ...info,
    existingProject: { id: "existing", name: "Existing" },
  });
  await user.clear(url);
  await user.type(url, "github.com/team/repo");
  await user.click(await screen.findByRole("button", { name: "Open existing project" }));
  expect(props.onExisting).toHaveBeenCalledWith("existing");
  expect(vi.mocked(api).mock.calls.every(([path]) => path.endsWith("inspect"))).toBe(true);
});
