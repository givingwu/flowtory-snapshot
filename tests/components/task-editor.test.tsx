import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import "@/i18n";
import { TaskEditor, taskTitle } from "@/components/workspace/task-editor";

function Harness({ initial = "word", run = false }: { initial?: string; run?: boolean }) {
  const [value, onChange] = useState(initial);
  return (
    <>
      <TaskEditor
        id="task"
        value={value}
        onChange={onChange}
        placeholder="Task"
        variant={run ? "run" : "default"}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

it("applies Markdown to the selected text and renders a safe preview", async () => {
  const user = userEvent.setup();
  render(<Harness run />);
  const input = screen.getByPlaceholderText("Task") as HTMLTextAreaElement;
  input.focus();
  input.setSelectionRange(0, 4);
  await user.click(screen.getByRole("button", { name: /Bold/i }));
  expect(screen.getByTestId("value")).toHaveTextContent("**word**");
  for (const name of [/Italic/i, /Insert link/i, /Inline code/i, /^List$/])
    await user.click(screen.getByRole("button", { name }));
  fireEvent.change(input, {
    target: {
      value:
        "[safe](https://example.com) [bad](javascript:alert)\n\n![image](data:image/png;base64,YQ==)",
    },
  });
  await user.click(screen.getByRole("button", { name: "Preview", exact: true }));
  expect(screen.getByRole("link", { name: "safe" })).toHaveAttribute("href", "https://example.com");
  expect(screen.getByText("bad").closest("a")).not.toHaveAttribute(
    "href",
    expect.stringContaining("javascript:"),
  );
  expect(screen.getByRole("img", { name: "image" })).toHaveAttribute(
    "src",
    "data:image/png;base64,YQ==",
  );
  await user.click(screen.getByRole("button", { name: "Write", exact: true }));
  expect(screen.getByPlaceholderText("Task")).toBeVisible();
  expect(taskTitle("![only](data:image/png;base64,YQ==)")).toBe("🖼");
  expect(taskTitle("\n# A real task\nmore")).toBe("A real task");
});

it("embeds selected, pasted and dropped images while preserving hidden image tokens", async () => {
  const user = userEvent.setup();
  const { container } = render(<Harness initial="![existing](data:image/png;base64,YQ==)" />);
  const input = screen.getByPlaceholderText("Task") as HTMLTextAreaElement;
  expect(input.value).toContain("task-image:1");
  fireEvent.change(input, { target: { value: input.value + " retained" } });
  expect(screen.getByTestId("value")).toHaveTextContent("data:image/png;base64,YQ==");
  const file = new File(["png"], "proof.png", { type: "image/png" });
  await user.upload(container.querySelector('input[type="file"]')!, file);
  await waitFor(() => expect(screen.getByTestId("value")).toHaveTextContent("proof.png"));
  fireEvent.paste(input, {
    clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }] },
  });
  fireEvent.dragOver(input, { dataTransfer: { types: ["Files"] } });
  fireEvent.drop(input, {
    dataTransfer: { files: [new File(["gif"], "dropped.gif", { type: "image/gif" })] },
  });
  await waitFor(() => expect(screen.getByTestId("value")).toHaveTextContent("dropped.gif"));
});

it("rejects oversized image drops without replacing the task", async () => {
  render(<Harness />);
  const file = new File([new Uint8Array(750001)], "large.png", { type: "image/png" });
  fireEvent.drop(screen.getByPlaceholderText("Task"), { dataTransfer: { files: [file] } });
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("value")).toHaveTextContent("word");
});
