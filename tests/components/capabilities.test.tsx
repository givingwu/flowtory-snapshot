import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import "@/i18n";
import { JsonEditor, SkillExecutionEditor } from "@/components/workspace/capabilities";
import { Agent } from "@/shared/contracts.mts";

// Keep the test component stable across renders, matching production hook lifecycle.
function Harness({
  initialSkill,
}: {
  initialSkill: import("@/shared/contracts.mts").AgentDef["skills"][number];
}) {
  const [skill, setSkill] = useState(initialSkill);
  return (
    <>
      <SkillExecutionEditor skill={skill} onChange={setSkill} />
      <output aria-label="Skill identity">{skill.id}</output>
    </>
  );
}

describe("real capability editing", () => {
  it("retains invalid JSON locally until it becomes a valid argv", async () => {
    const seen: unknown[] = [];
    render(
      <JsonEditor
        label="Command JSON"
        value={["node", "--version"]}
        onChange={(v) => {
          if (!Array.isArray(v)) throw Error();
          seen.push(v);
        }}
      />,
    );
    const user = userEvent.setup(),
      input = screen.getByRole("textbox", { name: "Command JSON" });
    await user.clear(input);
    await user.type(input, "invalid");
    expect(screen.getByRole("alert")).toBeVisible();
    expect(seen).toHaveLength(0);
    await user.clear(input);
    await user.paste('["node","test.cjs"]');
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(seen.at(-1)).toEqual(["node", "test.cjs"]);
  });
  it("switches instruction Skills to an executable command without losing its identity", async () => {
    const a = Agent.parse({
      id: "a",
      name: "a",
      purpose: "",
      version: 1,
      tools: [],
      allowlist: [],
      context: "isolated",
      timeout: 1,
      writes: "none",
      skills: [{ id: "skill", name: "Skill", description: "Instructions" }],
    });
    render(<Harness initialSkill={a.skills[0]} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Execution" }), "command");
    expect(screen.getByRole("textbox", { name: "Command · JSON argument array" })).toHaveValue(
      '[\n  "node",\n  "--version"\n]',
    );
    expect(screen.getByLabelText("Skill identity")).toHaveTextContent("skill");
  });
});
