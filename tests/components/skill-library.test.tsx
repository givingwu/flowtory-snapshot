import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import "@/i18n";
import { AgentSkillLibrary } from "@/components/workspace/agent-skill-library";
import { api } from "@/lib/api";
import { agents } from "@/lib/workflow-model";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
const skill = {
  id: "proof",
  name: "Proof",
  description: "Check the evidence",
  sourcePath: "/fixture/proof/SKILL.md",
  execution: { kind: "instructions" as const, text: "Check the evidence" },
};
const result = {
  folders: [
    { path: "/fixture", status: "scanned", count: 2 },
    { path: "/missing", status: "missing", count: 0 },
  ],
  skills: [
    { path: skill.sourcePath, skill },
    {
      path: "/fixture/other",
      skill: { ...skill, id: "other", name: "Other", sourcePath: "/fixture/other" },
    },
  ],
  truncated: true,
};
beforeEach(() => {
  vi.mocked(api).mockReset();
});

it("filters the shared library without scanning local directories", async () => {
  const user = userEvent.setup();
  render(<AgentSkillLibrary agents={agents} />);
  await user.click(screen.getByRole("button", { name: "Skill library", exact: true }));
  const filter = screen.getByRole("textbox");
  await user.type(filter, "Locate the bug");
  expect(screen.getByRole("dialog")).toHaveTextContent("Locate the bug");
  await user.clear(filter);
  await user.type(filter, "no-such-skill");
  expect(screen.getByRole("dialog")).not.toHaveTextContent("Locate the bug");
  expect(api).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Cancel", exact: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("blocks duplicates and preserves selected imports when persistence rejects or fails", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockResolvedValue(result);
  const onImport = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(Error("Storage unavailable"))
    .mockResolvedValueOnce(true);
  render(
    <AgentSkillLibrary
      agents={[]}
      existingSkills={[skill]}
      onImport={onImport}
      triggerLabel="Scan folders"
    />,
  );
  await user.click(screen.getByRole("button", { name: /Scan folders/ }));
  const boxes = await screen.findAllByRole("checkbox");
  expect(boxes[0]).toBeDisabled();
  expect(boxes[0]).not.toBeChecked();
  expect(boxes[1]).toBeChecked();
  await user.click(boxes[1]);
  expect(screen.getByRole("button", { name: "Import 0 skills" })).toBeDisabled();
  await user.click(boxes[1]);
  const submit = screen.getByRole("button", { name: "Import 1 skills" });
  await user.click(submit);
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(onImport.mock.calls[0][0]).toEqual([
    expect.objectContaining({ name: "Other", id: expect.any(String) }),
  ]);
  expect(onImport.mock.calls[0][0][0].id).not.toBe("other");
  await user.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Storage unavailable");
  await user.click(submit);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("imports only explicitly selected SKILL.md files and reports malformed selections", async () => {
  const user = userEvent.setup();
  vi.mocked(api).mockRejectedValue(Error("Default scan unavailable"));
  const onImport = vi.fn().mockResolvedValue(true);
  const { container } = render(<AgentSkillLibrary agents={[]} onImport={onImport} row compact />);
  await user.click(screen.getByRole("button", { name: /Scan folders/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Default scan unavailable");
  const picker =
    container.querySelector('input[type="file"]') || document.querySelector('input[type="file"]')!;
  fireEvent.change(picker, { target: { files: [new File(["ignored"], "readme.txt")] } });
  expect(await screen.findByRole("alert")).not.toHaveTextContent("Default scan unavailable");
  const file = new File(["selected"], "SKILL.md");
  Object.defineProperties(file, {
    webkitRelativePath: { value: "selected/proof/SKILL.md" },
    text: { value: async () => "---\nname: Selected proof\n---\n# Evidence\n\nCheck it." },
  });
  fireEvent.change(picker, { target: { files: [file] } });
  const choice = await screen.findByRole("checkbox");
  expect(choice).toBeChecked();
  expect(within(screen.getByRole("dialog")).getByText("Selected proof")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Import 1 skills" }));
  expect(onImport).toHaveBeenCalledWith([
    expect.objectContaining({
      name: "Selected proof",
      sourcePath: "selected/proof/SKILL.md",
      execution: { kind: "instructions", text: "# Evidence\n\nCheck it." },
    }),
  ]);
});
