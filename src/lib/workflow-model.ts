import { z } from "zod";
import { botTools, validateRoster } from "../../shared/bot-tools.mts";
import defaults from "../../shared/default-studio.json" with { type: "json" };
import { validateDetourPolicy } from "../../shared/detours.mts";
import { validateStepConfig } from "../../shared/step-config.mts";
import type { Agent, Flow, FlowStep, Project, Store } from "../../shared/studio.mts";
import {
  AgentSchema,
  FlowSchema,
  ProjectSchema,
  ProjectSourceSchema,
  SkillSchema,
  StepSchema,
  StoreSchema,
} from "../../shared/studio.mts";

export type { Agent, Flow, FlowStep, Project, Store };
export {
  AgentSchema,
  FlowSchema,
  ProjectSchema,
  ProjectSourceSchema,
  SkillSchema,
  StepSchema,
  StoreSchema,
};

const skill = (name: string, description: string) => ({
  id: crypto.randomUUID(),
  name,
  description,
});
export const agents = AgentSchema.array().parse([
  {
    id: "locator",
    name: "locator",
    purpose: "Reads the repo and finds the thing. Never writes.",
    version: 2,
    tools: ["read", "search", "tests"],
    allowlist: [],
    context: "read-only · 30 files / step",
    timeout: 10,
    writes: "none",
    skills: [
      skill("Read task and context", "Inspect the provided task and repository context"),
      skill("Locate the bug", "Find relevant code and cite file references"),
    ],
    archived: false,
  },
  {
    id: "planner",
    name: "planner",
    purpose: "Turns a diagnosis into an ordered plan.",
    version: 2,
    tools: [],
    allowlist: [],
    context: "reasoning only · no repo",
    timeout: 10,
    writes: "none",
    skills: [skill("Propose a fix plan", "Explain changes, risks and rollback")],
    archived: false,
  },
  {
    id: "implementer",
    name: "implementer",
    purpose: "Writes the diff, inside a worktree.",
    version: 2,
    tools: ["write", "patch"],
    allowlist: [],
    context: "worktree · no push · no merge",
    timeout: 10,
    writes: "worktree",
    skills: [skill("Implement the fix", "Make a scoped code change with regression tests")],
    archived: false,
  },
  {
    id: "verifier",
    name: "verifier",
    purpose: "Runs approved commands in an isolated context.",
    version: 2,
    tools: ["exec", "allowlist"],
    allowlist: ["pnpm test *", "git status"],
    context: "fresh checkout, isolated",
    timeout: 10,
    writes: "logs only, never the repo",
    skills: [
      skill(
        "Run an approved command",
        "Spawns exec inside the approved command list, streams stdout to the log",
      ),
      skill(
        "Read an exit code",
        "Maps 0 / non-zero to a check result, never to a business verdict",
      ),
      skill(
        "Attach evidence to a condition",
        "One command can prove more than one acceptance condition",
      ),
      skill("Flag stale evidence", "Marks evidence invalid when a watched file changes"),
    ],
    archived: false,
  },
  {
    id: "summarizer",
    name: "summarizer",
    purpose: "Reads evidence only, writes delivery.md.",
    version: 2,
    tools: ["read evidence"],
    allowlist: [],
    context: "evidence only · no repo access",
    timeout: 10,
    writes: "delivery.md",
    skills: [skill("Summarize delivery", "Describe verified work, gaps and evidence references")],
    archived: false,
  },
]);
const stepData: [
  string,
  string,
  string,
  FlowStep["operation"],
  string,
  string,
  number,
  boolean,
  boolean,
][] = [
  [
    "01",
    "Read task and context",
    "locator",
    "analysis",
    "task-brief.md",
    "Read the task and freeze acceptance conditions.",
    1,
    false,
    false,
  ],
  [
    "02",
    "Locate the bug",
    "locator",
    "planning",
    "diagnosis.md",
    "Read-only analysis with file references and risk assessment.",
    4,
    false,
    false,
  ],
  [
    "03",
    "Propose fix plan",
    "planner",
    "planning",
    "fix-plan.md",
    "Turn diagnosis into an ordered fix plan for human approval.",
    1,
    true,
    false,
  ],
  [
    "04",
    "Implement the fix",
    "implementer",
    "implementation",
    "diff.patch",
    "Implement the approved fix in an isolated worktree.",
    4,
    false,
    false,
  ],
  [
    "05",
    "Verify acceptance",
    "verifier",
    "testgen",
    "command logs · evidence map",
    "Run approved commands, then map evidence to each condition.",
    6,
    true,
    true,
  ],
  [
    "06",
    "Evidence check",
    "verifier",
    "verification",
    "verdict.json",
    "Independently check evidence against the final snapshot.",
    1,
    false,
    false,
  ],
  [
    "07",
    "Delivery summary",
    "summarizer",
    "summary",
    "delivery.md",
    "Summarize changes, evidence and limitations.",
    1,
    false,
    false,
  ],
];
export const bugfix: Flow = {
  id: "bugfix",
  name: "Bug fix with verification",
  version: 4,
  source: "team-core",
  description:
    "A method, not a prompt: each step names its agent, inputs, outputs and the evidence a run must produce. Gates stop the run wherever a human has to decide.",
  steps: stepData.map(
    ([id, name, agentId, operation, produces, description, budget, gate, parallel]) => ({
      id,
      name,
      agentId,
      operation,
      produces,
      description,
      budget,
      gate,
      parallel,
      inputs: id === "01" ? ["task", "acceptance"] : ["prior artifacts", "acceptance"],
      conditionMapped: id !== "04",
      config: {},
    }),
  ),
  archived: false,
};
export function migrateProjects(value: unknown): unknown {
  const data = value as {
    projects?: Array<{
      id: string;
      name: string;
      source?: unknown;
      target?: string;
      folders?: Array<{
        name: string;
        path: string;
      }>;
    }>;
  };
  if (!Array.isArray(data.projects)) return value;
  return {
    ...data,
    projects: data.projects.flatMap((p) => {
      if (p.source) return [p];
      const folders = p.folders || [];
      if (!folders.length)
        return [
          {
            id: p.id,
            name: p.name,
            source: { kind: "local", localPath: p.target || "" },
            legacyProjectId: p.id,
          },
        ];
      const primary = p.target || folders[0].path;
      return folders.map((f, i) => ({
        id: f.path === primary ? p.id : p.id + "-folder-" + i,
        name: f.path === primary ? p.name : p.name + " / " + f.name,
        source: { kind: "local", localPath: f.path },
        legacyProjectId: p.id,
      }));
    }),
  };
}
export function loadStore(): Store {
  const raw = localStorage.getItem("flowtory.studio.v2");
  if (raw) {
    try {
      return StoreSchema.parse(migrateProjects(JSON.parse(raw)));
    } catch {
      /* Keep the original record available for explicit recovery. */
    }
  }
  return StoreSchema.parse(structuredClone(defaults));
}
export const BundleSchema = z.object({
  format: z.literal("flowtory.bundle.v1"),
  workflow: FlowSchema,
  agents: z.array(AgentSchema),
  manifest: z.object({
    createdAt: z.string(),
    mode: z.enum(["bundle", "references", "workflow"]),
    requiredAgentIds: z.array(z.string()),
  }),
});
export function exportBundle(
  flow: Flow,
  allAgents: Agent[],
  mode: "bundle" | "references" | "workflow",
) {
  const required = new Set(flow.steps.map((s) => s.agentId).filter(Boolean));
  if (mode === "bundle" && flow.react && !flow.adoptedFromRunId)
    for (const agent of allAgents) if (!agent.archived) required.add(agent.id);
  const ids = [...required];
  const used = allAgents.filter((a) => ids.includes(a.id));
  if (mode === "bundle" && used.length !== ids.length)
    throw Error("Every step must have a known agent before export.");
  return {
    format: "flowtory.bundle.v1" as const,
    workflow: flow,
    agents: mode === "bundle" ? used : [],
    manifest: {
      createdAt: new Date().toISOString(),
      mode,
      requiredAgentIds: ids,
    },
  };
}
export function compile(
  flow: Flow,
  allAgents: Agent[],
  librarySkills: Agent["skills"] = [],
): import("../../shared/contracts.mts").WorkflowDef {
  if (flow.lifecycle === "draft") throw Error("Promote the draft before starting a run");
  if (flow.react && !flow.adoptedFromRunId) {
    if (flow.detourPolicy) throw Error("ReAct cannot use preset detours");
    const roster = allAgents
      .filter((bot) => !bot.archived)
      .map((bot) => ({ ...bot, reactTools: botTools(bot) }));
    validateRoster(roster);
    return {
      schemaVersion: 2,
      executionMode: "react",
      id: flow.id,
      name: flow.name,
      revision: flow.version,
      provenance: flow.provenance,
      agents: roster,
      steps: [],
    };
  }
  const active = allAgents
    .filter((a) => !a.archived)
    .map((agent) => ({
      ...agent,
      skills: [
        ...agent.skills,
        ...librarySkills.filter(
          (skill) =>
            !agent.skills.some((s) => s.id === skill.id) &&
            flow.steps.some(
              (step) =>
                step.agentId === agent.id &&
                step.operation === "skill" &&
                step.config.skillId === skill.id,
            ),
        ),
      ],
    }));
  const mapping: Record<
    FlowStep["operation"],
    import("../../shared/contracts.mts").StepDef["type"]
  > = {
    approval: "human.approval",
    analysis: "ai.analysis",
    planning: "ai.analysis",
    implementation: "ai.implementation",
    testgen: "command.check",
    verification: "ai.verification",
    summary: "artifact.summary",
    mcp: "mcp.call",
    skill: "skill.run",
    command: "command.run",
    ci: "remote.job",
    deploy: "deployment.apply",
    release: "release.apply",
    observe: "observation.check",
    branch: "control.branch",
    repeat: "control.repeat",
    "parallel-analysis": "control.parallel",
  };
  const workflow: import("../../shared/contracts.mts").WorkflowDef = {
    schemaVersion: 2,
    executionMode: flow.adoptedFromRunId ? "recorded" : undefined,
    detourPolicy: flow.detourPolicy,
    provenance: flow.provenance,
    id: flow.id,
    name: flow.name,
    revision: flow.version,
    agents: active.filter((a) =>
      flow.steps.some(
        (s) =>
          s.agentId === a.id ||
          (s.operation === "parallel-analysis" &&
            Array.isArray(s.config.branches) &&
            s.config.branches.some((b: { agentId?: string }) => b.agentId === a.id)),
      ),
    ),
    steps: flow.executionTemplate
      ? structuredClone(flow.executionTemplate)
      : flow.steps.flatMap((s) => {
          if (
            s.operation !== "approval" &&
            s.operation !== "summary" &&
            !active.some((a) => a.id === s.agentId)
          )
            throw Error("Missing or archived agent: " + s.agentId);
          const type = mapping[s.operation];
          const config = {
            ...s.config,
            ...(type.startsWith("ai.") || (flow.react && type === "artifact.summary")
              ? { prompt: s.description }
              : {}),
            ...(type === "command.check" ? { parallel: s.parallel, concurrency: 4 } : {}),
          };
          const node: import("../../shared/contracts.mts").StepDef = {
            id: s.id,
            type,
            title: s.name,
            agentId: s.agentId || undefined,
            timeoutMinutes: Math.min(s.budget, 60),
            dependsOn: [],
            config,
            capabilityProfile:
              type === "human.approval"
                ? "none"
                : type === "ai.implementation"
                  ? "workspace-write"
                  : type === "command.check"
                    ? "commands"
                    : "read-only",
          };
          validateStepConfig(node);
          const gate: import("../../shared/contracts.mts").StepDef = {
            id: "gate-" + s.id,
            type: "human.approval",
            title: "Approve " + s.name.toLowerCase(),
            dependsOn: [],
            config: { reason: s.description },
            capabilityProfile: "none",
          };
          if (type === "human.approval") return [node];
          return s.gate &&
            ["command.check", "remote.job", "deployment.apply", "release.apply"].includes(type)
            ? [gate, node]
            : s.gate
              ? [node, gate]
              : [node];
        }),
  };
  validateDetourPolicy(workflow);
  return workflow;
}
