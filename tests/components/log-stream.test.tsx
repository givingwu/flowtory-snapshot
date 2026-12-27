import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import "@/i18n";
import { LogStream } from "@/components/workspace/log-stream";

const events = [
  { type: "step.started", at: "2026-11-23T04:00:00Z", message: "verifier" },
  { type: "skill.invoked", at: "2026-11-23T04:00:01Z", message: "Attach evidence" },
  { type: "agent.message", at: "2026-11-23T04:00:02Z", message: "## Checking\n\nRead-only plan" },
  {
    type: "tool.called",
    at: "2026-11-23T04:00:03Z",
    message: "npm test",
    payload: { args: ["npm", "test"], result: "42 passed", durationMs: 1300 },
  },
  { type: "evidence.stale", at: "2026-11-23T04:00:04Z", message: "Evidence predates edit" },
  { type: "command.failed", at: "2026-11-23T04:00:05Z", message: "Build failed" },
  { type: "step.completed", at: "2026-11-23T04:00:06Z", message: "review" },
];
test("filters preserve errors, expanded details and RAW use the same ordered records", () => {
  render(<LogStream content={JSON.stringify(events)} startedAt={events[0].at} />);
  expect(
    screen.getAllByRole("button").find((el) => el.textContent?.includes("+3.0s")),
  ).toBeTruthy();
  fireEvent.click(screen.getByTitle("npm test"));
  expect(screen.getAllByText('"npm",', { exact: false })[0]).toBeVisible();
  expect(screen.getByText("42 passed")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /^Warn/ }));
  expect(screen.queryByTitle("npm test")).toBeNull();
  expect(screen.getByTitle("Evidence predates edit")).toBeVisible();
  expect(screen.getByTitle("Build failed")).toBeVisible();
  expect(screen.getByText("5 events hidden")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "RAW" }));
  expect(
    screen.getAllByTestId("log-raw-record").map((el) => JSON.parse(el.textContent!).type),
  ).toEqual(["evidence.stale", "command.failed"]);
  fireEvent.click(screen.getByRole("button", { name: /Show all events/ }));
  expect(screen.getAllByTestId("log-raw-record")).toHaveLength(7);
});
test("pause freezes rendered records while incoming data stays available exactly once on resume", () => {
  const view = render(<LogStream content={JSON.stringify(events.slice(0, 4))} running />);
  expect(screen.getByRole("button", { name: "FOLLOW" })).toHaveAttribute("aria-pressed", "true");
  view.rerender(<LogStream content={JSON.stringify(events)} running paused />);
  expect(screen.queryByTitle("Evidence predates edit")).toBeNull();
  expect(screen.getByText("Paused · 3 new events")).toBeVisible();
  view.rerender(<LogStream content={JSON.stringify(events)} running />);
  expect(screen.getAllByTitle("Evidence predates edit")).toHaveLength(1);
});
test("RAW preserves JSONL whitespace and unknown lines; search does not fabricate fields", () => {
  const first = ' { "type": "tool.called", "message": "retained" }';
  render(<LogStream content={first + "\nnot JSON"} searchOpen />);
  fireEvent.click(screen.getByRole("button", { name: "RAW" }));
  expect(screen.getAllByTestId("log-raw-record").map((el) => el.textContent)).toEqual([
    first,
    "not JSON",
  ]);
  fireEvent.change(screen.getByRole("textbox", { name: "Search logs" }), {
    target: { value: "retained" },
  });
  expect(screen.getAllByTestId("log-raw-record")).toHaveLength(1);
});
