import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import "@/i18n";
import {
  AcceptanceEditor,
  type CheckDraft,
  type ConditionDraft,
  newCondition,
} from "@/components/workspace/acceptance-editor";

function Harness({
  initial = [],
  initialChecks = [],
  task = "Fix the payment API and add regression tests",
}: {
  initial?: ConditionDraft[];
  initialChecks?: CheckDraft[];
  task?: string;
}) {
  const [conditions, onConditions] = useState(initial);
  const [checks, onChecks] = useState(initialChecks);
  return (
    <>
      <AcceptanceEditor
        task={task}
        conditions={conditions}
        checks={checks}
        scripts={[]}
        loading={false}
        error=""
        onConditions={onConditions}
        onChecks={onChecks}
      />
      <output data-testid="draft">{JSON.stringify({ conditions, checks })}</output>
    </>
  );
}
const state = () => JSON.parse(screen.getByTestId("draft").textContent || "{}");
const condition = (id: string, description: string): ConditionDraft => ({
  ...newCondition(),
  id,
  description,
});

it("edits optional/manual conditions without authorizing or executing commands", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "Add condition", exact: true }));
  await user.type(
    screen.getByRole("textbox", { name: "Condition 1", exact: true }),
    "The payment remains visible",
  );
  const card = within(screen.getByTestId("acceptance-card"));
  await user.click(card.getByRole("switch"));
  await user.click(card.getByRole("button", { name: "API test", exact: true }));
  await user.click(card.getByRole("button", { name: "API test", exact: true }));
  await user.click(card.getByRole("checkbox"));
  expect(state().conditions[0]).toMatchObject({
    description: "The payment remains visible",
    required: false,
    selected: false,
    command: [],
    methods: ["manual"],
  });
  await user.click(card.getByRole("checkbox"));
  expect(state().conditions[0].selected).toBe(true);
  await user.click(card.getByRole("button", { name: /Remove condition/ }));
  expect(state()).toEqual({ conditions: [], checks: [] });
});

it("rejects malformed argv, then edits command metadata and report formats", async () => {
  const user = userEvent.setup();
  render(
    <Harness initial={[condition("one", "Payment works"), condition("two", "Receipt works")]} />,
  );
  await user.click(screen.getAllByRole("button", { name: "Add command", exact: true })[0]);
  const command = screen.getByLabelText("Custom command · JSON argument array");
  fireEvent.change(command, { target: { value: '["node", 1]' } });
  await user.click(screen.getByRole("button", { name: "Add executable check", exact: true }));
  expect(screen.getByRole("alert")).toBeVisible();
  expect(state().checks).toEqual([]);
  fireEvent.change(command, { target: { value: '["node", "test.mjs"]' } });
  await user.click(screen.getByRole("button", { name: "Add executable check", exact: true }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  const editor = screen.getByLabelText("Command 1");
  fireEvent.change(editor, { target: { value: "not JSON" } });
  fireEvent.blur(editor);
  expect(screen.getByRole("alert")).toBeVisible();
  expect(editor).toHaveValue('["node","test.mjs"]');
  fireEvent.change(editor, { target: { value: '["node", "updated.mjs"]' } });
  fireEvent.blur(editor);
  expect(state().checks[0].command).toEqual(["node", "updated.mjs"]);
  fireEvent.change(screen.getByLabelText(/Report.*1/), {
    target: { value: " junit.xml, results.json, coverage.info, notes.txt, " },
  });
  expect(state().checks[0].reports.map((r: { format: string }) => r.format)).toEqual([
    "junit",
    "json",
    "lcov",
    "text",
  ]);
  await user.click(screen.getByText("Edit check details", { exact: true }));
  fireEvent.change(screen.getByLabelText("Name 1"), { target: { value: "Payment regression" } });
  await user.selectOptions(screen.getByLabelText(/Check type.*1/), "integration");
  await user.click(screen.getByRole("checkbox", { name: "AC-02", exact: true }));
  expect(state().checks[0]).toMatchObject({
    title: "Payment regression",
    kind: "integration",
    criterionIds: ["one", "two"],
  });
  await user.click(screen.getAllByRole("button", { name: /Remove check 1/ })[0]);
  expect(state().checks[0].criterionIds).toEqual(["two"]);
  await user.click(
    within(screen.getAllByTestId("acceptance-card")[1]).getByRole("button", {
      name: /Remove condition/,
    }),
  );
  expect(state().checks).toEqual([]);
});

it("re-suggests without duplicating edited slots and exposes project scripts for explicit selection", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      initial={[
        {
          ...condition("lint", "lint"),
          scope: "project",
          origin: "project",
          command: ["npm", "run", "lint"],
          selected: false,
        },
        {
          ...condition("slow", "build"),
          scope: "project",
          command: ["npm", "run", "build"],
          selected: false,
        },
      ]}
    />,
  );
  await user.click(screen.getByRole("button", { name: /Suggest from task/ }));
  const count = state().conditions.length;
  fireEvent.change(screen.getByRole("textbox", { name: "Condition 1", exact: true }), {
    target: { value: "My edited acceptance" },
  });
  await user.click(screen.getByRole("button", { name: /Re-suggest/ }));
  expect(state().conditions).toHaveLength(count);
  expect(state().conditions.find((c: ConditionDraft) => c.scope === "task").description).toBe(
    "My edited acceptance",
  );
  expect(state().conditions.find((c: ConditionDraft) => c.id === "lint").selected).toBe(true);
  const toggle = screen.getByRole("button", { name: /View command lint/ });
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText('["npm","run","lint"]')).toBeVisible();
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await user.click(screen.getByRole("checkbox", { name: /lint.*npm/ }));
  expect(state().conditions.find((c: ConditionDraft) => c.id === "lint").selected).toBe(false);
});

it("keeps the selection limit and surfaces unavailable project-script discovery", () => {
  const conditions = Array.from({ length: 40 }, (_, i) => condition(String(i), `Condition ${i}`));
  render(
    <AcceptanceEditor
      task=""
      conditions={conditions}
      checks={[]}
      scripts={[]}
      loading={false}
      error="Script discovery unavailable"
      onConditions={() => {}}
      onChecks={() => {}}
    />,
  );
  expect(screen.getByRole("button", { name: "Add condition", exact: true })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Suggest from task/ })).toBeDisabled();
  expect(screen.getByText("Script discovery unavailable")).toBeVisible();
});
