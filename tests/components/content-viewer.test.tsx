import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ContentViewer } from "@/components/workspace/content-viewer";
import "@/i18n";

it("renders Markdown reports with code and tables while retaining exact source", () => {
  const content =
    "# Verification\n\n**Passed**\n\n```ts\nconst result = true;\n```\n\n| Check | Result |\n| --- | --- |\n| Build | Pass |";
  render(<ContentViewer content={content} kind="report" />);
  expect(screen.getByRole("heading", { name: "Verification" })).toBeVisible();
  expect(screen.getByRole("table")).toBeVisible();
  expect(screen.getByText("const result = true;")).toBeVisible();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "raw" } });
  expect(document.querySelector("pre")?.textContent).toBe(content);
});
it("renders model messages from JSONL and preserves malformed or plain logs", () => {
  const content = [
    JSON.stringify({
      type: "item.completed",
      item: { type: "agent_message", text: "## Result\n\nDone" },
    }),
    JSON.stringify({ type: "turn.completed", usage: { input_tokens: 12 } }),
  ].join("\n");
  const view = render(<ContentViewer content={content} kind="runtime" />);
  fireEvent.click(screen.getByTitle("## Result Done"));
  expect(screen.getByRole("heading", { name: "Result" })).toBeVisible();
  fireEvent.click(screen.getByTitle("turn.completed"));
  fireEvent.click(screen.getByText("Raw JSON", { exact: true }));
  expect(screen.getByText(/input_tokens/)).toBeVisible();
  view.rerender(<ContentViewer content={'{"type":"start"}\nnot JSON'} kind="runtime" />);
  fireEvent.click(screen.getByRole("button", { name: "RAW" }));
  expect(
    screen
      .getAllByTestId("log-raw-record")
      .map((element) => element.textContent)
      .join("\n"),
  ).toBe('{"type":"start"}\nnot JSON');
});
it("does not execute HTML or javascript URLs from artifacts", () => {
  render(
    <ContentViewer
      content={"# Report\n<script>alert(1)</script>\n[unsafe](javascript:alert(1))"}
      kind="report"
    />,
  );
  expect(document.querySelector("script")).toBeNull();
  expect(screen.getByText("unsafe").closest("a")).toHaveAttribute("href", "");
});
