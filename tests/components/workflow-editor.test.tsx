import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import "@/i18n";
import { agents, bugfix, compile, type Flow } from "@/lib/workflow-model";
import { FlowEditor } from "@/routes/workflows/[id]/edit/page";

function commandFlow(): Flow {
  const flow = structuredClone(bugfix);
  flow.steps = [{ ...flow.steps[0], operation: "command", config: { argv: ["npm", "ci"] } }];
  return flow;
}

test("invalid command options cannot be saved, and malformed JSON cannot silently save an old value", async () => {
  const user = userEvent.setup(),
    onSave = vi.fn(),
    flow = commandFlow();
  flow.steps[0].config.timeoutMs = 180000;
  render(
    <FlowEditor
      flow={flow}
      agents={agents}
      onSave={onSave}
      onCancel={() => {}}
      onStep={() => {}}
    />,
  );
  await user.click(screen.getByRole("button", { name: /Save as v1/ }));
  expect(screen.getByRole("alert")).toHaveTextContent("timeoutMs");
  expect(onSave).not.toHaveBeenCalled();
  const config = screen.getByRole("textbox", { name: /Config ·/ });
  await user.clear(config);
  await user.paste("{");
  expect(screen.getByRole("button", { name: /Save as v1/ })).toBeDisabled();
  await user.clear(config);
  await user.paste('{"argv":["npm","ci"],"timeoutSeconds":180}');
  await user.click(screen.getByRole("button", { name: /Save as v1/ }));
  expect(onSave).toHaveBeenCalledOnce();
});

test("adding a delivery step after a command produces an independently valid executable definition", async () => {
  const user = userEvent.setup(),
    onSave = vi.fn();
  render(
    <FlowEditor
      flow={commandFlow()}
      agents={agents}
      onSave={onSave}
      onCancel={() => {}}
      onStep={() => {}}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Add step", exact: true }));
  await user.click(screen.getByRole("button", { name: /Save as v1/ }));
  expect(onSave).toHaveBeenCalledOnce();
  const saved = onSave.mock.calls[0][0];
  expect(compile(saved, agents).steps.map((step) => step.type)).toEqual([
    "command.run",
    "artifact.summary",
  ]);
});
