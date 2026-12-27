import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compileWorkflow, digest } from "../../server/domain/compiler.mts";
import { validateStepConfig } from "../../server/domain/step-config.mts";

const wf = {
  schemaVersion: 2,
  id: "property",
  name: "property",
  revision: 1,
  agents: [],
  steps: [
    {
      id: "check",
      title: "check",
      type: "command.check",
      config: { parallel: true, concurrency: 4 },
      dependsOn: [],
      capabilityProfile: "commands",
    },
  ],
};
describe("strict versioned execution contracts", () => {
  it("rejects every unknown command option instead of ignoring it", () => {
    fc.assert(
      fc.property(
        fc
          .stringMatching(/^[a-z]{5,15}$/)
          .filter((key) => !["parallel", "concurrency", "criterionIds"].includes(key)),
        (key) => {
          expect(() =>
            compileWorkflow({ ...wf, steps: [{ ...wf.steps[0], config: { [key]: true } }] }),
          ).toThrow(/invalid/);
        },
      ),
    );
  });
  it("accepts exactly the bounded concurrency range", () => {
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 100 }), (n) => {
        const valid = n >= 1 && n <= 8;
        const evaluate = () =>
          compileWorkflow({ ...wf, steps: [{ ...wf.steps[0], config: { concurrency: n } }] });
        if (valid) expect(evaluate).not.toThrow();
        else expect(evaluate).toThrow();
      }),
    );
  });
  it("distinguishes ordered argv arrays in the operation digest", () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.string(), { minLength: 2, maxLength: 8 })
          .filter((args) => new Set(args).size > 1),
        (args) => {
          const changed = [...args.slice(1), args[0]];
          if (JSON.stringify(args) !== JSON.stringify(changed))
            expect(digest(args)).not.toBe(digest(changed));
        },
      ),
    );
  });
  it("rejects release without a deployment and observation without a scope", () => {
    expect(() =>
      validateStepConfig({
        id: "release",
        title: "release",
        type: "release.apply",
        config: { argv: ["true"], environmentId: "test" },
        dependsOn: [],
        capabilityProfile: "commands",
      }),
    ).toThrow();
    expect(() =>
      validateStepConfig({
        id: "observe",
        title: "observe",
        type: "observation.check",
        config: { argv: ["true"], environmentId: "test" },
        dependsOn: [],
        capabilityProfile: "read-only",
      }),
    ).toThrow();
  });
});

it("disabled skills remain frozen but cannot be explicitly executed", () => {
  const agent = {
    id: "agent",
    name: "Agent",
    purpose: "",
    version: 1,
    tools: [],
    allowlist: [],
    context: "isolated",
    timeout: 1,
    writes: "none",
    skills: [{ id: "disabled", name: "Disabled", description: "", enabled: false }],
  };
  const workflow = {
    ...wf,
    agents: [agent],
    steps: [
      {
        id: "skill",
        title: "Skill",
        type: "skill.run",
        agentId: "agent",
        dependsOn: [],
        capabilityProfile: "read-only",
        config: { skillId: "disabled" },
      },
    ],
  };
  expect(() => compileWorkflow(workflow)).toThrow("Skill step requires an existing bound skill");
  expect(
    compileWorkflow({
      ...workflow,
      agents: [{ ...agent, skills: [{ ...agent.skills[0], enabled: true }] }],
    }).workflow.agents[0].skills[0].enabled,
  ).toBe(true);
});
