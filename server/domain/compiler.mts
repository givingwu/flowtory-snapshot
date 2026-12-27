import { createHash } from "node:crypto";
import { validateRoster } from "../../shared/bot-tools.mts";
import { Argv, Workflow, type WorkflowDef } from "../../shared/contracts.mts";
import { BranchConfig, ParallelConfig, RepeatConfig } from "../../shared/control.mts";
import { validateDetourPolicy } from "../../shared/detours.mts";
import { validateStepConfig } from "./step-config.mts";
export const digest = (value: unknown) =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");
export function compileWorkflow(input: unknown): { workflow: WorkflowDef; hash: string } {
  const workflow = Workflow.parse(input),
    ids = new Set<string>();
  let implementation = false,
    commands = false,
    approval = false,
    approvalGeneration = 0,
    implementationGeneration = -1;
  const agents = new Map(workflow.agents.map((a) => [a.id, a]));
  if (agents.size !== workflow.agents.length) throw Error("Duplicate agent ID");
  for (const agent of workflow.agents)
    if (new Set(agent.skills.map((s) => s.id)).size !== agent.skills.length)
      throw Error("Duplicate skill ID in " + agent.id);
  if (workflow.executionMode === "react") validateRoster(workflow.agents);
  for (const s of workflow.steps) {
    if (ids.has(s.id)) throw Error("Duplicate step ID: " + s.id);
    validateStepConfig(s);
    for (const dep of s.dependsOn)
      if (!ids.has(dep)) throw Error(`${s.id}: input dependency ${dep} must be an earlier step`);
    ids.add(s.id);
    if (s.agentId && !agents.has(s.agentId)) throw Error(`${s.id}: missing agent ${s.agentId}`);
    if (s.type.startsWith("ai.") && !s.agentId)
      throw Error(`${s.id}: an AI step requires an agent`);
    if (s.type === "human.approval") {
      approval = true;
      approvalGeneration++;
    }
    if (s.type === "ai.implementation") {
      if (implementation && implementationGeneration === approvalGeneration)
        throw Error("A workflow may implement at most once per explicit human approval");
      implementationGeneration = approvalGeneration;
      if (!approval) throw Error("Implementation requires an explicit preceding human approval");
      if (s.capabilityProfile !== "workspace-write")
        throw Error("Implementation needs workspace-write capability");
      implementation = true;
    }
    if (s.type === "command.check") {
      commands = true;
      if (
        s.config.concurrency !== undefined &&
        (!Number.isInteger(s.config.concurrency) ||
          Number(s.config.concurrency) < 1 ||
          Number(s.config.concurrency) > 8)
      )
        throw Error("Command concurrency must be 1–8");
    }
    if (s.type === "ai.verification" && !commands)
      throw Error("Independent verification must follow command checks");
    if (s.type === "mcp.call" && (!s.config.serverId || !s.config.tool || !s.agentId))
      throw Error("MCP call needs a server, tool and bound agent");
    if (
      s.type === "skill.run" &&
      !agents
        .get(s.agentId || "")
        ?.skills.some((k) => k.id === s.config.skillId && k.enabled !== false)
    )
      throw Error("Skill step requires an existing bound skill");
    if (["remote.job", "deployment.apply", "release.apply", "observation.check"].includes(s.type)) {
      Argv.parse(s.config.argv);
      for (const key of ["windowSeconds", "intervalSeconds", "minimumSamples"])
        if (
          s.config[key] !== undefined &&
          (!Number.isInteger(s.config[key]) ||
            Number(s.config[key]) < 1 ||
            Number(s.config[key]) > 3600)
        )
          throw Error("Observation limits must be integers from 1 to 3600");
      if (s.type !== "observation.check" && !approval)
        throw Error("External side effects require an explicit approval");
    }
    if (s.type === "ai.analysis" || s.type === "ai.verification") {
      if (s.capabilityProfile !== "read-only")
        throw Error("Analysis and verification must be read-only");
    }
    if (s.type === "ai.implementation" && agents.get(s.agentId!)?.writes === "none")
      throw Error("Agent does not permit worktree writes");
  }
  validateControlFlow(workflow);
  validateDetourPolicy(workflow);
  return { workflow: structuredClone(workflow), hash: digest(workflow) };
}

/** Control edges are explicit and bounded. Only observational AI work may be repeated. */
function validateControlFlow(workflow: WorkflowDef) {
  const steps = workflow.steps,
    indices = new Map(steps.map((s, i) => [s.id, i]));
  const predecessors: number[][] = steps.map(() => []);
  for (const [index, step] of steps.entries()) {
    let next = [index + 1];
    if (step.type === "control.branch") {
      const config = BranchConfig.parse(step.config);
      next = [config.thenStepId, config.elseStepId].map((id) => {
        const target = indices.get(id);
        if (target === undefined || target <= index)
          throw Error("Branch targets must be later workflow steps");
        return target;
      });
    }
    if (step.type === "control.repeat") {
      const config = RepeatConfig.parse(step.config),
        target = indices.get(config.targetStepId);
      if (target === undefined || target >= index)
        throw Error("Repeat target must be an earlier step");
      if (
        steps
          .slice(target, index)
          .some(
            (s) =>
              !["ai.analysis", "ai.verification", "artifact.summary", "control.parallel"].includes(
                s.type,
              ),
          )
      )
        throw Error(
          "Repeat bodies may contain only read-only AI, parallel analysis and summaries; side effects are never retried",
        );
    }
    if (step.type === "control.parallel") {
      const config = ParallelConfig.parse(step.config);
      if (new Set(config.branches.map((b) => b.id)).size !== config.branches.length)
        throw Error("Parallel branch IDs must be unique");
      for (const branch of config.branches) {
        if (!workflow.agents.some((a) => a.id === branch.agentId))
          throw Error("Parallel branch requires an existing agent");
        if (steps.some((s) => s.id === step.id + "__" + branch.id))
          throw Error("Parallel branch ID conflicts with a workflow step");
      }
    }
    if (
      step.type === "ai.analysis" ||
      step.type === "ai.verification" ||
      step.type === "control.parallel"
    ) {
      const agentIds =
        step.type === "control.parallel"
          ? ParallelConfig.parse(step.config).branches.map((b) => b.agentId)
          : [step.agentId];
      for (const id of agentIds)
        if (
          workflow.agents
            .find((a) => a.id === id)
            ?.skills.some((s) => s.execution && ["command", "mcp"].includes(s.execution.kind))
        )
          throw Error(
            "Read-only AI cannot execute command or MCP Skills; use a separately approved step",
          );
    }
    for (const target of next) if (target < steps.length) predecessors[target].push(index);
  }
  const dominators: Set<number>[] = [];
  for (const [index, step] of steps.entries()) {
    const parents = predecessors[index].filter((p) => dominators[p]?.size);
    if (index !== 0 && !parents.length) {
      dominators[index] = new Set();
      continue;
    }
    const common =
      index === 0
        ? new Set<number>()
        : new Set(
            [...dominators[parents[0]]].filter((v) => parents.every((p) => dominators[p].has(v))),
          );
    const prior = [...common].map((i) => steps[i]);
    for (const dep of step.dependsOn)
      if (!common.has(indices.get(dep)!)) throw Error("A branch may skip required input " + dep);
    if (step.type === "ai.implementation" && !prior.some((s) => s.type === "human.approval"))
      throw Error("Every implementation path requires human approval");
    if (step.type === "ai.verification" && !prior.some((s) => s.type === "command.check"))
      throw Error("Every verification path requires command checks");
    common.add(index);
    dominators[index] = common;
  }
}
