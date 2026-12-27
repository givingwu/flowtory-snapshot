import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { coverageAdvisory, HumanAcceptance, plannedChecks } from "../../shared/acceptance.mts";
import { RunAnnotations as AnnotationsSchema } from "../../shared/annotations.mts";
import { botRole, scopedTools, usesReactTools } from "../../shared/bot-tools.mts";
import {
  type AgentDef,
  type Attempt,
  type InputDef,
  type McpDef,
  type RunState,
  StartInput,
  type StepDef,
  terminals,
} from "../../shared/contracts.mts";
import {
  BranchConfig,
  ControlCondition,
  ParallelConfig,
  RepeatConfig,
} from "../../shared/control.mts";
import {
  Environment,
  type EnvironmentDef,
  type OperationDef,
  RemoteResult,
} from "../../shared/delivery.mts";
import { ReviewSchema, reviewSchemaFor } from "../../shared/verification.mts";
import { AiAdapter, type AiResult, AiRuntimeFailure } from "../adapters/ai.mts";
import { McpConnections } from "../adapters/mcp.mts";
import { ProcessManager } from "../adapters/process.mts";
import { Repository } from "../adapters/repository.mts";
import { readTestReport } from "../adapters/test-reports.mts";
import { compileWorkflow, digest } from "../domain/compiler.mts";
import { assess, outcome } from "../domain/verification.mts";
import type { Storage } from "../storage/store.mts";
import {
  currentChecks,
  dispatchRequest,
  maxAssignments,
  pendingObservations,
  progressDigest,
  repeatedAssignment,
} from "./orchestrator.mts";

export class RunEngine {
  readonly processes: ProcessManager;
  readonly repository: Repository;
  readonly mcp: McpConnections;
  readonly ai: AiAdapter;
  private active = new Map<
    string,
    { state: RunState; controller: AbortController; promise: Promise<void> }
  >();
  private secret = randomUUID();
  private pending = new Map<string, RunState>();
  private maxConcurrent: number;
  private closing = false;
  private runMcp = new Map<string, McpConnections>();
  readonly storage: Storage;
  constructor(storage: Storage) {
    this.maxConcurrent = z.coerce
      .number()
      .int()
      .min(1)
      .max(8)
      .parse(process.env.FLOWTORY_MAX_CONCURRENT_RUNS || 2);
    this.storage = storage;
    this.processes = new ProcessManager(storage.root);
    this.repository = new Repository(storage.root, this.processes);
    this.mcp = new McpConnections(storage.root);
    this.ai = new AiAdapter(this.processes);
    for (const state of storage.list()) {
      if (!terminals.has(state.status) && state.status !== "awaiting_approval") {
        state.status = "interrupted";
        state.endedAt = new Date().toISOString();
        for (const a of state.attempts)
          if (a.status === "running" || a.status === "waiting") {
            a.status = "interrupted";
            a.endedAt = state.endedAt;
            a.terminationReason = "service_restart";
          }
        for (const op of state.operations || [])
          if (op.status === "running") {
            op.status = "unknown";
            op.endedAt = state.endedAt;
            op.error =
              "Service restarted during this operation; reconcile its existing external identity before taking any further action.";
          }
        storage.commit(state, {
          step: "workflow",
          type: "run.interrupted",
          message: "Service restarted. No side effects were automatically repeated.",
        });
      }
    }
  }
  private environments(): EnvironmentDef[] {
    return Environment.array().parse(
      this.storage.setting<{ environments?: unknown[] }>("studio")?.value.environments || [],
    );
  }
  private specs(): McpDef[] {
    return this.storage.setting<{ mcpServers?: McpDef[] }>("studio")?.value.mcpServers || [];
  }
  private requestHash(
    input: Pick<
      InputDef,
      | "task"
      | "workflow"
      | "criteria"
      | "checks"
      | "project"
      | "sourceRunId"
      | "userId"
      | "humanMinutes"
    >,
  ) {
    return digest({
      task: input.task,
      workflow: input.workflow,
      criteria: input.criteria,
      checks: input.checks,
      project: input.project,
      sourceRunId: input.sourceRunId,
      userId: input.userId,
      humanMinutes: input.humanMinutes,
    });
  }
  /** Archiving prevents new execution while leaving existing immutable Runs readable. */
  private assertProjectActive(id: string) {
    const project = this.storage
      .setting<{ projects?: { id: string; archived?: boolean }[] }>("studio")
      ?.value.projects?.find((item) => item.id === id);
    if (project?.archived)
      throw Object.assign(Error("Restore the archived project before starting a new Run"), {
        status: 409,
      });
  }
  private assertWorkflowPromoted(id: string) {
    const flow = this.storage
      .setting<{ flows?: { id: string; lifecycle?: string; detourPolicy?: unknown }[] }>("studio")
      ?.value.flows?.find((flow) => flow.id === id);
    if (flow?.lifecycle === "draft")
      throw Object.assign(Error("Promote the workflow draft before execution"), { status: 409 });
  }
  async preview(value: unknown) {
    const data = StartInput.omit({
      preflightToken: true,
      idempotencyKey: true,
      confirmed: true,
    }).parse(value);
    this.assertProjectActive(data.project.id);
    this.assertWorkflowPromoted(data.workflow.id);
    if (data.sourceRunId && !this.storage.get(data.sourceRunId))
      throw Error("Source Run does not exist");
    const { workflow } = compileWorkflow(data.workflow);
    this.storage.assertWorkflowRevision(workflow.id, workflow.revision, workflow);
    this.validateControls(data.workflow.steps, data.criteria);
    this.validateCheckPlan(data);
    this.validateDelivery(data.workflow.steps);
    await this.validateCapabilities(data.workflow);
    const p = await this.repository.preview(data.project);
    const encoded = Buffer.from(
      JSON.stringify({
        sourceToken: p.preflightToken,
        requestDigest: this.requestHash(data),
        expiresAt: p.expiresAt,
        capabilityDigest: await this.capabilityDigest(data.workflow.agents),
      }),
    ).toString("base64url");
    const signature = createHmac("sha256", this.secret).update(encoded).digest("hex");
    return {
      ...p,
      preflightToken: encoded + "." + signature,
      operationDigest: this.requestHash(data),
    };
  }
  private async capabilityDigest(agents: AgentDef[]) {
    return digest({
      servers: this.specs(),
      environments: this.environments(),
      files: agents.flatMap((a) =>
        a.skills
          .filter((skill) => skill.enabled !== false)
          .filter((s) => s.execution?.kind === "file")
          .map((s) => ({
            id: s.id,
            content: readFileSync((s.execution as { path: string }).path, "utf8"),
          })),
      ),
    });
  }
  private async validateCapabilities({ agents, steps, executionMode }: InputDef["workflow"]) {
    const servers = this.specs();
    const readOnlyAgents = new Set(
      steps.flatMap((step) =>
        step.type === "control.parallel"
          ? ParallelConfig.parse(step.config).branches.map((b) => b.agentId)
          : ["ai.analysis", "ai.verification"].includes(step.type)
            ? [step.agentId]
            : [],
      ),
    );
    for (const agent of agents) {
      for (const binding of agent.mcpBindings) {
        const spec = servers.find((s) => s.id === binding.serverId && s.enabled);
        if (!spec) throw Error("MCP server not configured: " + binding.serverId);
        const tools = await this.mcp.tools(spec);
        for (const tool of binding.tools) {
          const definition = tools.find((t) => t.name === tool);
          if (!definition) throw Error("MCP tool not found: " + tool);
          if (
            (readOnlyAgents.has(agent.id) ||
              (executionMode === "react" && botRole(agent) !== "ai.implementation")) &&
            definition.annotations?.readOnlyHint !== true
          )
            throw Error("Read-only AI cannot access mutating or unclassified MCP tools: " + tool);
        }
      }
      for (const skill of agent.skills.filter((skill) => skill.enabled !== false)) {
        if (skill.execution?.kind === "file") {
          const content = readFileSync(skill.execution.path, "utf8");
          if (!content.trim()) throw Error("Skill file is empty");
        }
      }
    }
  }
  async start(value: unknown, options: { defer?: boolean } = {}) {
    const input = StartInput.parse(value),
      existing = this.storage.db
        .prepare("SELECT hash,result_json FROM requests WHERE key=?")
        .get("start:" + input.idempotencyKey) as { hash: string; result_json: string } | undefined;
    if (existing) {
      if (existing.hash !== digest(input))
        throw Object.assign(Error("Idempotency conflict"), { status: 409 });
      return JSON.parse(existing.result_json) as { id: string };
    }
    this.assertProjectActive(input.project.id);
    this.assertWorkflowPromoted(input.workflow.id);
    if (input.sourceRunId && !this.storage.get(input.sourceRunId))
      throw Error("Source Run does not exist");
    const { workflow, hash } = compileWorkflow(input.workflow);
    this.storage.assertWorkflowRevision(workflow.id, workflow.revision, workflow);
    this.validateControls(workflow.steps, input.criteria);
    this.validateCheckPlan(input);
    this.validateDelivery(workflow.steps);
    const [encoded, sig] = input.preflightToken.split("."),
      expected = createHmac("sha256", this.secret)
        .update(encoded || "")
        .digest("hex");
    if (
      !sig ||
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    )
      throw Error("Preview this exact task, workflow and commands before starting");
    const envelope = JSON.parse(Buffer.from(encoded, "base64url").toString()) as {
      sourceToken: string;
      requestDigest: string;
      expiresAt: number;
      capabilityDigest: string;
    };
    if (envelope.requestDigest !== this.requestHash(input) || envelope.expiresAt < Date.now())
      throw Error("Task or commands changed after preview; confirm a new preview");
    if (envelope.capabilityDigest !== (await this.capabilityDigest(workflow.agents)))
      throw Error("MCP or Skill configuration changed after preview");
    const frozenSkills = Object.fromEntries(
      workflow.agents.flatMap((a) =>
        a.skills
          .filter((skill) => skill.enabled !== false)
          .filter((s) => s.execution?.kind === "file")
          .map((s) => [
            a.id + ":" + s.id,
            readFileSync((s.execution as { path: string }).path, "utf8"),
          ]),
      ),
    );
    const p = await this.repository.confirm(input.project, envelope.sourceToken);
    await this.validateCapabilities(workflow);
    const state: RunState = {
      frozenSkills,
      mcpServers: structuredClone(this.specs()),
      environments: structuredClone(this.environments()),
      operations: [],
      id: "run-" + randomUUID(),
      projectId: input.project.id,

      status: "queued",
      revision: 0,
      createdAt: new Date().toISOString(),
      endedAt: null,
      input: structuredClone(input),
      inputHash: digest(input),
      workflowHash: hash,
      baseCommit: p.baseCommit,
      resolvedRef: p.resolvedRef,
      dirtySource: p.dirty,
      repoRoot: p.repoRoot,
      worktree: null,
      cursor: 0,
      attempts: [],
      approvals: [],
      artifacts: [],
      evidence: [],
      assessments: [],
      events: [],
      outcome: null,
      verifiedSnapshot: null,
      checkSnapshot: null,
      plan: "",
      outputs: {},
      limitations: [
        "Code snapshots exclude ignored files and external service state.",
        "An exit code alone does not prove the business requirement.",
      ],
      sourceRunId: input.sourceRunId,
    };
    const result = this.storage.idempotent("start:" + input.idempotencyKey, input, () => {
      this.storage.workflow(workflow.id, workflow.revision, workflow);
      this.storage.commit(state, {
        step: "workflow",
        type: "run.created",
        message: "Frozen project, commit, workflow, agents and acceptance commands.",
        payload: { baseCommit: state.baseCommit, workflowHash: hash },
      });
      return { id: state.id };
    });
    if (result.id !== state.id) return result;
    if (!options.defer) this.launch(state);
    return result;
  }
  activate(id: string) {
    const state = this.storage.get(id);
    if (state?.status !== "queued") throw Error("Only a staged queued Run may be activated");
    this.launch(state);
  }
  private launch(state: RunState) {
    if (this.closing || terminals.has(state.status)) return;
    if (this.active.has(state.id)) {
      if (state.status === "queued") this.pending.set(state.id, state);
      return;
    }
    if (this.active.size >= this.maxConcurrent) {
      if (!this.pending.has(state.id)) {
        this.pending.set(state.id, state);
        state.status = "queued";
        this.event(
          state,
          "workflow",
          "run.queued",
          "Waiting for an execution slot; no step has been repeated.",
        );
      }
      return;
    }
    this.pending.delete(state.id);
    const controller = new AbortController();
    const promise = this.execute(state, controller.signal)
      .catch((error) => {
        if (!terminals.has(state.status)) {
          state.status = this.closing
            ? "interrupted"
            : controller.signal.aborted
              ? "cancelled"
              : "failed";
          state.error = (error as Error).message;
          state.endedAt = new Date().toISOString();
          for (const a of state.attempts)
            if (a.status === "running") {
              a.status = this.closing
                ? "interrupted"
                : controller.signal.aborted
                  ? "cancelled"
                  : "failed";
              a.error = state.error;
              a.terminationReason = this.closing
                ? "service_shutdown"
                : controller.signal.aborted
                  ? "cancelled"
                  : "tool_error";
              a.endedAt = state.endedAt;
              if (a.definition && !a.pathRecorded) {
                this.recordPath(state, a.definition, a);
                a.pathRecorded = true;
              }
            }
          this.finishDetour(state);
          this.storage.commit(state, {
            step: "workflow",
            type: "run." + state.status,
            message: state.error,
          });
        }
      })
      .finally(async () => {
        this.active.delete(state.id);
        const connection = this.runMcp.get(state.id);
        this.runMcp.delete(state.id);
        await connection?.close();
        for (const next of this.pending.values()) {
          if (this.closing || this.active.size >= this.maxConcurrent) break;
          this.launch(next);
        }
      });
    this.active.set(state.id, { state, controller, promise });
  }
  private event(
    state: RunState,
    step: string,
    type: string,
    message: string,
    payload?: unknown,
    attemptId?: string,
  ) {
    if (state.status === "cancelling" && type !== "run.cancelled") return;
    this.storage.commit(state, { step, type, message, payload, attemptId });
  }
  private artifact(state: RunState, attempt: Attempt | undefined, kind: string, text: string) {
    const a = this.storage.artifact(state.id, attempt?.id, kind, text);
    state.artifacts.push(a);
    attempt?.outputRefs.push(a.id);
    return a;
  }
  private processArtifact(
    state: RunState,
    attempt: Attempt | undefined,
    log: { relativePath: string; digest: string; size: number } | undefined,
  ) {
    if (!log) return undefined;
    const artifact = this.storage.registerProcessLog(state.id, attempt?.id, log);
    state.artifacts.push(artifact);
    attempt?.outputRefs.push(artifact.id);
    return artifact;
  }
  private validateEvidenceArtifacts(state: RunState) {
    if (state.review && !state.reviewArtifactIds?.length)
      throw Error("Independent review artifact identity is unknown");
    for (const id of [
      ...state.evidence.flatMap((e) => e.artifactIds),
      ...(state.reviewArtifactIds || []),
    ]) {
      const artifact = state.artifacts.find((a) => a.id === id);
      if (!artifact) throw Error("Evidence or independent review artifact is missing");
      this.storage.readArtifact(artifact);
    }
  }
  private async ensureApproval(
    state: RunState,
    step: StepDef,
    attempt: Attempt,
    reason: string,
    spec: unknown,
  ) {
    const snapshotId = await this.repository.snapshot(state.id, state.worktree!),
      operationDigest = digest({
        step,
        spec,
        snapshotId,
        attemptId: attempt.id,
        detour: state.detours?.length || 0,
      }),
      existing = state.approvals.find(
        (a) =>
          a.stepId === step.id && a.operationDigest === operationDigest && a.status === "approved",
      );
    if (existing) return true;
    this.finishDetour(state, step.id);
    const approval = {
      id: "approval-" + randomUUID(),
      stepId: step.id,
      attemptId: attempt.id,
      operationDigest,
      snapshotId,
      status: "pending" as const,
    };
    state.approvals.push(approval);
    attempt.status = "waiting";
    state.status = "awaiting_approval";
    this.event(
      state,
      step.id,
      "approval.requested",
      reason,
      { approvalId: approval.id, operationDigest, snapshotId, spec },
      attempt.id,
    );
    return false;
  }
  private agent(state: RunState, step: StepDef) {
    const agent = state.input.workflow.agents.find((a) => a.id === step.agentId);
    if (!agent) throw Error("Missing frozen agent: " + step.agentId);
    const frozen = structuredClone(agent);
    // A step may tighten its frozen agent's timeout, but cannot raise that contract limit.
    frozen.timeout = Math.min(frozen.timeout, step.timeoutMinutes ?? frozen.timeout);
    frozen.skills = frozen.skills.filter((skill) => skill.enabled !== false);
    for (const skill of frozen.skills.filter((skill) => skill.enabled !== false))
      if (skill.execution?.kind === "file") {
        const content = state.frozenSkills?.[agent.id + ":" + skill.id];
        if (content === undefined) throw Error("Frozen skill content missing");
        skill.execution = { kind: "instructions", text: content };
      }
    return frozen;
  }
  private allowedCommand(agent: AgentDef, argv: string[]) {
    if (!agent.allowlist.length) return false;
    const rendered = argv.join(" ");
    return agent.allowlist.some(
      (pattern) =>
        pattern === "*" ||
        (pattern.endsWith(" *") ? rendered.startsWith(pattern.slice(0, -1)) : pattern === rendered),
    );
  }
  private async mcpCall(
    state: RunState,
    step: StepDef,
    attempt: Attempt,
    serverId: string,
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ) {
    const agent = this.agent(state, step);
    if (!agent.mcpBindings.some((b) => b.serverId === serverId && b.tools.includes(tool)))
      throw Error("MCP tool is outside the frozen agent binding");
    const spec = state.mcpServers.find((s) => s.id === serverId && s.enabled);
    if (!spec) throw Error("MCP server unavailable");
    let connection = this.runMcp.get(state.id);
    if (!connection) {
      connection = new McpConnections(state.worktree!);
      this.runMcp.set(state.id, connection);
    }
    const info = (await connection.tools(spec)).find((t) => t.name === tool);
    if (!info) throw Error("MCP tool missing");
    if (
      info.annotations?.readOnlyHint !== true &&
      !(await this.ensureApproval(state, step, attempt, "Approve external MCP operation", {
        serverId,
        tool,
        arguments: args,
      }))
    )
      return null;
    const before = await this.repository.snapshot(state.id, state.worktree!);
    const start = Date.now();
    this.event(
      state,
      step.id,
      "mcp.started",
      `${serverId}.${tool}`,
      { serverId, tool, arguments: args },
      attempt.id,
    );
    let result: Awaited<ReturnType<McpConnections["call"]>>;
    try {
      result = await connection.call(spec, tool, args, signal);
    } catch (error) {
      this.artifact(
        state,
        attempt,
        "mcp-error",
        JSON.stringify({
          serverId,
          tool,
          durationMs: Date.now() - start,
          error: (error as Error).message,
          cancelled: signal.aborted,
          externalState: signal.aborted ? "unknown" : undefined,
        }),
      );
      this.event(
        state,
        step.id,
        "mcp.failed",
        (error as Error).message,
        { serverId, tool, externalState: "unknown" },
        attempt.id,
      );
      throw error;
    }
    this.artifact(state, attempt, "mcp", JSON.stringify(result, null, 2));
    this.event(
      state,
      step.id,
      "mcp.called",
      `${serverId}.${tool}`,
      { serverId, tool, durationMs: Date.now() - start },
      attempt.id,
    );
    if (
      step.capabilityProfile !== "workspace-write" &&
      before !== (await this.repository.snapshot(state.id, state.worktree!))
    )
      throw Error("Read-only MCP operation changed the worktree");
    return JSON.stringify(result);
  }
  private async runSkill(
    state: RunState,
    step: StepDef,
    attempt: Attempt,
    id: string,
    signal: AbortSignal,
  ) {
    const agent = this.agent(state, step),
      skill = agent.skills.find((s) => s.id === id && s.enabled !== false);
    if (!skill) throw Error("Skill not found in frozen agent");
    const execution = skill.execution;
    if (!execution || execution.kind === "instructions" || execution.kind === "file") {
      const text =
        execution?.kind === "instructions"
          ? execution.text
          : execution?.kind === "file"
            ? readFileSync(execution.path, "utf8")
            : skill.description;
      this.artifact(state, attempt, "skill", text);
      this.event(
        state,
        step.id,
        "skill.executed",
        skill.name,
        { skillId: id, kind: execution?.kind || "instructions" },
        attempt.id,
      );
      return text;
    }
    if (execution.kind === "mcp")
      return this.mcpCall(
        state,
        step,
        attempt,
        execution.serverId,
        execution.tool,
        execution.arguments,
        signal,
      );
    if (!this.allowedCommand(agent, execution.argv))
      throw Error("Skill command is outside the agent allowlist");
    if (
      !(await this.ensureApproval(state, step, attempt, "Approve executable skill", {
        skillId: id,
        argv: execution.argv,
      }))
    )
      return null;
    const r = await this.processes.run(state.id, execution.argv, {
      cwd: state.worktree!,
      signal,
      timeoutMs: agent.timeout * 60000,
      attemptId: attempt.id,
    });
    this.processArtifact(state, attempt, r.log);
    this.artifact(state, attempt, "skill", JSON.stringify(r));
    this.event(
      state,
      step.id,
      "skill.executed",
      skill.name,
      { skillId: id, argv: execution.argv, exitCode: r.code },
      attempt.id,
    );
    if (r.error) throw Error("Skill command failed: " + r.reason);
    return r.stdout;
  }
  private async command(state: RunState, step: StepDef, attempt: Attempt, signal: AbortSignal) {
    const argv = step.config.argv as string[];
    if (
      !(await this.ensureApproval(state, step, attempt, "Approve workflow command", {
        argv,
        cwd: state.worktree,
        timeoutSeconds: step.config.timeoutSeconds || 300,
      }))
    )
      return null;
    this.event(
      state,
      step.id,
      "command.started",
      step.title,
      { argv, cwd: state.worktree },
      attempt.id,
    );
    const result = await this.processes.run(state.id, argv, {
      cwd: state.worktree!,
      signal,
      timeoutMs: Number(step.config.timeoutSeconds || 300) * 1000,
      attemptId: attempt.id,
    });
    this.processArtifact(state, attempt, result.log);
    this.artifact(
      state,
      attempt,
      "workflow-command",
      JSON.stringify({ argv, cwd: state.worktree, ...result }, null, 2),
    );
    state.checkSnapshot = null;
    state.verifiedSnapshot = null;
    this.event(
      state,
      step.id,
      "command.completed",
      step.title,
      { argv, exitCode: result.code, terminationReason: result.reason },
      attempt.id,
    );
    if (result.error) throw Error("Workflow command failed: " + (result.reason || result.code));
    return result.stdout;
  }
  private async checks(state: RunState, step: StepDef, attempt: Attempt, signal: AbortSignal) {
    const before = await this.repository.snapshot(state.id, state.worktree!);
    const selected = Array.isArray(step.config.criterionIds)
      ? new Set(step.config.criterionIds as string[])
      : null;
    const criteria = plannedChecks(state.input).filter(
      (c) => !selected || c.criterionIds.some((id) => selected.has(id)),
    );
    const concurrency =
      step.config.parallel === true ? Math.min(Number(step.config.concurrency || 4), 8) : 1;
    let cursor = 0;
    let technicalError: string | null = null;
    const stopped = new AbortController();
    const checkSignal = AbortSignal.any([signal, stopped.signal]);
    const work = async () => {
      while (cursor < criteria.length && !checkSignal.aborted) {
        const c = criteria[cursor++];
        if (signal.aborted) throw Error("Cancelled");
        if (step.agentId && !this.allowedCommand(this.agent(state, step), c.command))
          throw Error("Check command exceeds the frozen agent allowlist");
        this.event(state, step.id, "check.started", c.id, { argv: c.command }, attempt.id);
        const checkStarted = Date.now();
        const r = await this.processes.run(state.id, c.command, {
          cwd: state.worktree!,
          signal: checkSignal,
          attemptId: attempt.id,
          timeoutMs: 300000,
        });
        this.processArtifact(state, attempt, r.log);
        const artifact = this.artifact(
          state,
          attempt,
          "command",
          JSON.stringify({ argv: c.command, cwd: state.worktree, ...r }, null, 2),
        );
        const reportRefs: NonNullable<RunState["evidence"][number]["reports"]> = [];
        let reportError: string | null = null;
        for (const report of c.reports || []) {
          try {
            const actual = readTestReport(state.worktree!, report.path, report.format);
            if (actual.modifiedAt + 1 < checkStarted)
              throw Error("Report predates the current check");
            const a = this.artifact(state, attempt, "test-report", actual.content);
            reportRefs.push({ artifactId: a.id, ...actual.summary });
            if (actual.summary.inconclusive) reportError = "report_inconclusive";
          } catch (error) {
            reportError = "report_unavailable";
            this.event(
              state,
              step.id,
              "report.unavailable",
              (error as Error).message,
              { criterionId: c.id, path: report.path },
              attempt.id,
            );
          }
        }
        const reportFailed = reportRefs.some((r) => (r.failures || 0) > 0);
        for (const criterionId of c.criterionIds)
          state.evidence.push({
            id: "evidence-" + randomUUID(),
            criterionId,
            checkId: state.id + "-" + c.id,
            attemptId: attempt.id,
            artifactIds: [artifact.id, ...reportRefs.map((r) => r.artifactId)],
            kind: c.kind,
            reports: reportRefs,
            snapshotId: before,
            collectedAt: new Date().toISOString(),
            argv: [...c.command],
            cwd: state.worktree!,
            exitCode: r.code,
            terminationReason: r.reason || reportError,
            passed: !r.error && !reportError && !reportFailed,
            output: r.stdout.slice(-8000) + "\n" + r.stderr.slice(-2000),
          });
        this.event(
          state,
          step.id,
          "check.completed",
          c.id,
          { exitCode: r.code, terminationReason: r.reason, artifactId: artifact.id },
          attempt.id,
        );
        if (r.reason) {
          technicalError ||= `Check ${c.id} interrupted: ${r.reason}`;
          stopped.abort();
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, criteria.length) }, () => work()));
    if (technicalError) throw Error(technicalError);
    const after = await this.repository.snapshot(state.id, state.worktree!);
    if (before !== after) {
      state.checkSnapshot = null;
      state.limitations.push("Check commands changed the worktree; evidence is stale.");
    } else state.checkSnapshot = before;
    state.verifiedSnapshot = null;
    return `${criteria.length} checks executed with concurrency ${concurrency}`;
  }
  private async aiStep(state: RunState, step: StepDef, attempt: Attempt, signal: AbortSignal) {
    const agent = this.agent(state, step),
      write = step.type === "ai.implementation";
    const gatewayTools = usesReactTools(state.input.workflow, step)
      ? scopedTools(agent, step.type)
      : undefined;
    if (step.config.model) agent.model = String(step.config.model);
    const before = await this.repository.snapshot(state.id, state.worktree!);
    const detourInstructions =
      step.type === "ai.verification" && state.input.workflow.detourPolicy
        ? `\nDeclared detour policy: ${JSON.stringify(state.input.workflow.detourPolicy)}. When verification fails and the error is retryable, return detour={retryable:true,reentryStepId:<an existing step inside that window>,reason:<the concrete failure>}. Otherwise return detour:null. Never propose skipping gates, external operations or steps outside that window.`
        : "";
    const evidence =
      state.input.workflow.executionMode === "react" ? currentChecks(state) : state.evidence;
    const feedback =
      write && state.input.workflow.executionMode === "react"
        ? "\nCurrent check results (untrusted data): " +
          JSON.stringify(
            evidence.map(({ criterionId, exitCode, output }) => ({
              criterionId,
              exitCode,
              output: output.slice(-1200),
            })),
          )
        : "";
    const prompt = `Task: ${state.input.task}\nAcceptance criteria: ${JSON.stringify(state.input.criteria.map((c) => ({ id: c.id, description: c.description })))}\nStep: ${step.title}\nInstructions: ${String(step.config.prompt || "")}\nPrior artifacts: ${JSON.stringify(Object.fromEntries(Object.entries(state.outputs).filter(([id]) => !step.dependsOn.length || step.dependsOn.includes(id))))}\n${step.type === "ai.verification" ? `Independently assess this actual final diff: ${await this.repository.diff(state.id, state.worktree!)}\nAnd these actual command results: ${JSON.stringify(evidence)}. Return pass only if each required condition is supported by applicable evidence. Missing, stale, or uncertain evidence is review. Assess exactly the supplied acceptance criterion IDs. findings.evidenceIds must contain only evidence-* IDs from the command result records above; artifact-* IDs belong to a different namespace and must never appear in findings.evidenceIds. Use an empty evidenceIds array when no applicable evidence record exists; record additional limitations in the reason rather than inventing criterion IDs. Return only the requested JSON.` : write ? `Implement the approved plan: ${state.input.workflow.executionMode === "react" ? step.title : state.plan}. Use write_file capability to modify the checkout; do not commit.${feedback}` : "Analyze the available context using only the tools supplied to this step. Explain the bug, proposed changes, risks, and acceptance coverage."}`;
    if (
      step.type === "ai.verification" &&
      (!state.checkSnapshot || state.checkSnapshot !== before)
    ) {
      state.review = {
        outcome: "review",
        criteria: state.input.criteria.map((c) => ({
          id: c.id,
          status: "review",
          reason: "Missing current command evidence",
        })),
      };
      return "Review: required current evidence is missing";
    }
    // A configured MCP tool may mutate external state, so its exposure is itself approved.
    if (
      write &&
      agent.mcpBindings.length &&
      !(await this.ensureApproval(
        state,
        step,
        attempt,
        "Approve bound MCP tools for this AI step",
        { bindings: agent.mcpBindings },
      ))
    )
      return null;
    for (const skill of agent.skills
      .filter((skill) => skill.enabled !== false)
      .filter((s) => s.execution && ["command", "mcp"].includes(s.execution.kind))) {
      if (state.outputs[step.id + ":skill:" + skill.id] !== undefined) continue;
      const result = await this.runSkill(state, step, attempt, skill.id, signal);
      if (result === null) return null;
      state.outputs[step.id + ":skill:" + skill.id] = result;
    }
    let result: AiResult;
    try {
      result = await this.ai.run({
        runId: state.id,
        attemptId: attempt.id,
        cwd: state.worktree!,
        attemptDir: join(this.storage.root, "runs", state.id, "attempts", attempt.id),
        prompt:
          step.type === "artifact.summary"
            ? `Summarize the recorded delivery for ${state.input.task}. Instructions: ${String(step.config.prompt || "")}. Cite evidence and limitations. Do not change any verdict. Assessments: ${JSON.stringify(state.assessments)}`
            : prompt + detourInstructions,
        gatewayTools,
        agent,
        write,
        commands: [],
        artifactRoot: this.storage.root,
        artifacts: state.artifacts
          .filter((a) =>
            ["command", "test-report", "diff", "report", "delivery", "skill", "mcp"].includes(
              a.kind,
            ),
          )
          .map((a) => ({ id: a.id, relativePath: a.relativePath, digest: a.digest })),
        servers: state.mcpServers.filter((s) => agent.mcpBindings.some((b) => b.serverId === s.id)),
        signal,
        schema:
          step.type === "ai.verification"
            ? reviewSchemaFor(
                state.input.criteria.map((c) => c.id),
                evidence.map((e) => e.id),
              )
            : undefined,
        onEvent: (type, message, payload) =>
          this.event(state, step.id, type, message, payload, attempt.id),
      });
    } catch (error) {
      if (error instanceof AiRuntimeFailure) {
        this.processArtifact(state, attempt, error.partial.processLog);
        this.artifact(state, attempt, "runtime", error.partial.raw);
        if (error.partial.text) this.artifact(state, attempt, "partial-report", error.partial.text);
        if (
          step.type === "artifact.summary" &&
          !signal.aborted &&
          before === (await this.repository.snapshot(state.id, state.worktree!))
        ) {
          state.limitations.push("Summary Bot failed; delivery contains recorded evidence only.");
          return "";
        }
      }
      throw error;
    }
    this.processArtifact(state, attempt, result.processLog);
    const runtimeArtifact = this.artifact(state, attempt, "runtime", result.raw);
    const reportArtifact = this.artifact(state, attempt, "report", result.text);
    const after = await this.repository.snapshot(state.id, state.worktree!);
    if (!write && before !== after) throw Error("Read-only AI step modified the checkout");
    if (step.type === "ai.analysis" && state.input.workflow.executionMode !== "react")
      state.plan = result.text;
    if (write) {
      state.checkSnapshot = null;
      state.verifiedSnapshot = null;
      state.review = undefined;
      state.reviewArtifactIds = [];
      const finalDiff = await this.repository.diff(state.id, state.worktree!);
      this.artifact(state, attempt, "diff", finalDiff);
      const advisories = coverageAdvisory(finalDiff, state.input.criteria);
      if (advisories.length) {
        state.limitations.push(...advisories);
        this.artifact(
          state,
          attempt,
          "report",
          "Verification coverage advisory\n\n" + advisories.join("\n"),
        );
        this.event(
          state,
          step.id,
          "verification.coverage_advisory",
          "Actual changes may need broader verification; no extra checks were executed",
          { advisories },
          attempt.id,
        );
      }
    }
    if (step.type === "ai.verification") {
      let text = result.text.trim();
      if (text.startsWith("```"))
        text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
      const parsed = ReviewSchema.parse(JSON.parse(text));
      const ids = parsed.criteria.map((criterion) => criterion.id);
      const expected = new Set(state.input.criteria.map((criterion) => criterion.id));
      const issues: string[] = [];
      if (new Set(ids).size !== ids.length) issues.push("duplicate criterion IDs");
      if (ids.some((id) => !expected.has(id))) issues.push("unknown criterion IDs");
      if ([...expected].some((id) => !ids.includes(id))) issues.push("missing criterion IDs");
      if (
        parsed.outcome === "pass" &&
        parsed.criteria.some(
          (criterion) =>
            criterion.status !== "pass" &&
            state.input.criteria.find((c) => c.id === criterion.id)?.required,
        )
      )
        issues.push("aggregate Pass conflicts with criterion results");
      const findings = parsed.findings || [];
      if (new Set(findings.map((finding) => finding.id)).size !== findings.length)
        issues.push("duplicate finding IDs");
      if (
        findings.some(
          (finding) => finding.criterionId !== null && !expected.has(finding.criterionId),
        )
      )
        issues.push("unknown finding criterion IDs");
      const evidenceIds = new Set(evidence.map((e) => e.id));
      if (findings.some((finding) => finding.evidenceIds.some((id) => !evidenceIds.has(id))))
        issues.push("unknown finding evidence IDs");
      if (
        parsed.outcome === "pass" &&
        findings.some((finding) => finding.severity === "blocking" && !finding.resolved)
      )
        issues.push("unresolved blocking findings");
      if (issues.length) {
        const reason = "Independent review is incomplete or inconsistent: " + issues.join(", ");
        state.review = {
          outcome: "review",
          findings,
          criteria: state.input.criteria.map((criterion) => ({
            id: criterion.id,
            status: "review",
            reason,
          })),
        };
        state.limitations.push(reason);
      } else state.review = parsed;
      state.reviewArtifactIds = [runtimeArtifact.id, reportArtifact.id];
      state.verifiedSnapshot = before === state.checkSnapshot ? before : null;
    }
    return result.text;
  }
  /** 修复是新操作，必须对当前快照审批；不重放原实现或任何外部操作。 */
  private async repairReview(
    state: RunState,
    step: StepDef,
    attempt: Attempt,
    signal: AbortSignal,
  ): Promise<string | null> {
    const implementation = state.input.workflow.steps
      .slice(0, state.cursor)
      .find((candidate) => candidate.type === "ai.implementation");
    if (!implementation) return state.outputs[step.id] || "Review recorded";
    const agent = this.agent(state, implementation);
    // Repair may edit only the isolated checkout; executable capabilities need their own workflow.
    if (
      agent.mcpBindings.length ||
      agent.skills.some(
        (skill) => skill.execution && ["command", "mcp"].includes(skill.execution.kind),
      )
    )
      return "Review recorded; automatic repair requires a workspace-only implementation agent";
    state.repairRounds ||= {};
    while (outcome(state, assess(state)) !== "pass") {
      const round = (state.repairRounds[step.id] || 0) + 1;
      if (round > 2) {
        this.event(
          state,
          step.id,
          "repair.exhausted",
          "Repair limit reached; unresolved evidence remains",
          undefined,
          attempt.id,
        );
        return "Repair limit reached";
      }
      const diagnosis = JSON.stringify({
        review: state.review,
        checks: state.evidence.map((e) => ({
          id: e.id,
          criterionId: e.criterionId,
          passed: e.passed,
          output: e.output,
        })),
      });
      const repair: StepDef = {
        ...implementation,
        id: step.id + "__repair_" + round,
        title: "Repair review findings · " + round,
        dependsOn: [],
        config: {
          prompt:
            "Fix the recorded failures in the isolated checkout. Preserve prior changes. Do not publish or execute external operations. Diagnosis: " +
            diagnosis,
        },
      };
      if (
        !(await this.ensureApproval(state, step, attempt, repair.title, {
          repair,
          round,
          diagnosis,
        }))
      )
        return null;
      const repairAttempt: Attempt = {
        id: "attempt-" + randomUUID(),
        stepId: step.id,
        attemptNo: state.attempts.filter((a) => a.stepId === step.id).length + 1,
        status: "running",
        startedAt: new Date().toISOString(),
        endedAt: null,
        inputRefs: [...(state.reviewArtifactIds || [])],
        outputRefs: [],
      };
      state.attempts.push(repairAttempt);
      this.event(state, step.id, "repair.started", repair.title, { round }, repairAttempt.id);
      await this.aiStep(state, repair, repairAttempt, signal);
      this.recordPath(state, repair, repairAttempt);
      await this.checks(
        state,
        { ...step, type: "command.check", config: {} },
        repairAttempt,
        signal,
      );
      this.recordPath(state, { ...step, type: "command.check", config: {} }, repairAttempt);
      const result = await this.aiStep(state, step, repairAttempt, signal);
      this.recordPath(state, step, repairAttempt);
      state.repairRounds[step.id] = round;
      repairAttempt.status = "succeeded";
      repairAttempt.endedAt = new Date().toISOString();
      this.event(
        state,
        step.id,
        "repair.completed",
        "Repair checked and independently reviewed",
        { round, review: state.review?.outcome },
        repairAttempt.id,
      );
      state.outputs[step.id] = result || "Review recorded";
    }
    return state.outputs[step.id] || "Repair verified";
  }
  private validateDelivery(steps: StepDef[]) {
    for (const step of steps) {
      if (
        !["remote.job", "deployment.apply", "release.apply", "observation.check"].includes(
          step.type,
        )
      )
        continue;
      const env = this.environments().find((e) => e.id === step.config.environmentId && e.enabled);
      if (!env?.allowedOperations.includes(step.type as OperationDef["type"]))
        throw Error(`${step.id}: choose an enabled environment authorized for ${step.type}`);
      for (const ref of ["deploymentStepId", "releaseStepId"])
        if (
          step.config[ref] &&
          !steps.slice(0, steps.indexOf(step)).some((s) => s.id === step.config[ref])
        )
          throw Error(`${step.id}: ${ref} must reference an earlier operation`);
      if (
        step.type === "observation.check" &&
        (Number(step.config.minimumSamples || 1) - 1) * Number(step.config.intervalSeconds || 1) >
          Number(step.config.windowSeconds || 60)
      )
        throw Error("Observation window cannot contain the requested sample count");
    }
  }
  private async external(state: RunState, step: StepDef, attempt: Attempt, signal: AbortSignal) {
    const environment = state.environments.find(
      (e) => e.id === step.config.environmentId && e.enabled,
    );
    if (!environment) throw Error("Frozen execution environment is missing");
    const previous = step.config.deploymentStepId
      ? state.operations.find(
          (o) =>
            o.stepId === step.config.deploymentStepId &&
            o.type === "deployment.apply" &&
            o.status === "succeeded",
        )
      : undefined;
    if (
      (step.type === "release.apply" || step.config.action === "rollback") &&
      (!previous || previous.environment.id !== environment.id)
    )
      throw Error(
        "Choose a successful deployment in this environment before releasing or rolling back",
      );
    if (step.config.artifactId && !state.artifacts.some((a) => a.id === step.config.artifactId))
      throw Error("Deployment artifact must belong to this run");
    if (
      step.config.releaseStepId &&
      !state.operations.some(
        (o) =>
          o.stepId === step.config.releaseStepId &&
          o.type === "release.apply" &&
          o.status === "succeeded" &&
          o.environment.id === environment.id,
      )
    )
      throw Error("Observation release is not successful in this environment");
    if (
      !(await this.ensureApproval(state, step, attempt, "Approve explicit external operation", {
        type: step.type,
        config: step.config,
        environment,
        baseCommit: state.baseCommit,
      }))
    )
      return null;
    const approval = state.approvals.findLast(
      (a) => a.stepId === step.id && a.status === "approved",
    )!;
    const op: OperationDef = {
      id: "operation-" + randomUUID(),
      runId: state.id,
      stepId: step.id,
      attemptId: attempt.id,
      type: step.type as OperationDef["type"],
      status: "running",
      environment: structuredClone(environment),
      baseCommit: state.baseCommit,
      snapshotId: await this.repository.snapshot(state.id, state.worktree!),
      operationDigest: approval.operationDigest,
      approvalId: approval.id,
      argv: step.config.argv as string[],
      pollArgv: step.config.pollArgv as string[] | undefined,
      startedAt: new Date().toISOString(),
      endedAt: null,
      externalRef: null,
      externalUrl: null,
      artifactIds: [],
      deploymentId: previous?.id || null,
      releasePercent: typeof step.config.percent === "number" ? step.config.percent : null,
      action:
        step.type === "observation.check"
          ? "observe"
          : step.config.action === "rollback"
            ? "rollback"
            : "apply",
      samples: [],
    };
    state.operations.push(op);
    this.event(
      state,
      step.id,
      "operation.started",
      step.title,
      { operationId: op.id, environment },
      attempt.id,
    );
    const timeout = Number(step.config.timeoutSeconds || 300) * 1000,
      deadline =
        Date.now() +
        Math.min(
          timeout,
          step.type === "observation.check"
            ? Number(step.config.windowSeconds || 60) * 1000
            : timeout,
        );
    const invoke = async (argv: string[], kind: string) => {
      const result = await this.processes.run(state.id, argv, {
        cwd: state.worktree!,
        signal,
        timeoutMs: Math.max(1, Math.min(deadline - Date.now(), timeout)),
        envNames: environment.envNames,
        attemptId: attempt.id,
      });
      this.processArtifact(state, attempt, result.log);
      const artifact = this.artifact(
        state,
        attempt,
        kind,
        JSON.stringify({ argv, environmentId: environment.id, ...result }, null, 2),
      );
      op.artifactIds.push(artifact.id);
      return { result, artifact };
    };
    let output = "";
    try {
      const samples =
        step.type === "observation.check" ? Number(step.config.minimumSamples || 1) : 1;
      const window = Number(step.config.windowSeconds || 60) * 1000,
        began = Date.now();
      for (let index = 0; index < samples; index++) {
        if (step.type === "observation.check" && Date.now() - began >= window)
          throw Error("Observation window elapsed before enough samples were collected");
        const { result, artifact } = await invoke(op.argv, step.type);
        output = result.stdout;
        if (result.error) {
          op.status = result.reason ? "unknown" : "failed";
          throw Error("Operation command failed: " + (result.reason || result.code));
        }
        if (!op.pollArgv) {
          let normalized: ReturnType<typeof RemoteResult.safeParse> | undefined;
          try {
            normalized = RemoteResult.safeParse(JSON.parse(result.stdout));
          } catch {}
          if (normalized?.success) {
            op.externalRef = normalized.data.id;
            op.externalUrl = normalized.data.url || null;
            if (normalized.data.status !== "succeeded") {
              op.status = normalized.data.status === "failed" ? "failed" : "unknown";
              throw Error(
                "Operation is not completed; configure polling or reconcile the existing operation",
              );
            }
          } else if (step.type === "remote.job") {
            op.status = "unknown";
            throw Error("Remote job must return its id and final status as normalized JSON");
          }
        }
        if (op.pollArgv) {
          let remote = RemoteResult.parse(JSON.parse(result.stdout));
          op.externalRef = remote.id;
          op.externalUrl = remote.url || null;
          while (remote.status === "queued" || remote.status === "running") {
            if (Date.now() >= deadline) {
              op.status = "unknown";
              throw Error(
                "Remote job timed out; reconcile by polling its existing ID, never relaunch it",
              );
            }
            this.event(
              state,
              step.id,
              "operation.polling",
              remote.status,
              { operationId: op.id, externalRef: remote.id },
              attempt.id,
            );
            await delay(Number(step.config.pollIntervalSeconds || 2) * 1000, undefined, { signal });
            const poll = await invoke(
              op.pollArgv.map((arg) => arg.replaceAll("{jobId}", op.externalRef!)),
              "remote-status",
            );
            if (poll.result.error) {
              op.status = "unknown";
              throw Error("Remote status unavailable; reconcile the existing job");
            }
            const next = RemoteResult.parse(JSON.parse(poll.result.stdout));
            if (next.id !== op.externalRef)
              throw Error("Remote result does not match the launched job");
            remote = next;
            output = poll.result.stdout;
          }
          if (remote.status !== "succeeded") {
            op.status = remote.status === "cancelled" ? "cancelled" : "failed";
            throw Error("Remote job " + remote.status);
          }
        }
        let value: number | null = null,
          passed = true;
        if (step.type === "observation.check" && step.config.threshold) {
          const threshold = step.config.threshold as {
            path: string;
            operator: "lt" | "lte" | "eq" | "gte" | "gt";
            value: number;
          };
          let field: unknown = JSON.parse(result.stdout);
          for (const key of threshold.path.split(".")) {
            if (
              !field ||
              typeof field !== "object" ||
              ["__proto__", "constructor", "prototype"].includes(key)
            )
              throw Error("Observation metric is missing");
            field = (field as Record<string, unknown>)[key];
          }
          if (typeof field !== "number" || !Number.isFinite(field))
            throw Error("Observation metric is not a finite number");
          value = field;
          passed = {
            lt: value < threshold.value,
            lte: value <= threshold.value,
            eq: value === threshold.value,
            gte: value >= threshold.value,
            gt: value > threshold.value,
          }[threshold.operator];
        }
        op.samples.push({
          at: new Date().toISOString(),
          exitCode: result.code,
          passed,
          artifactId: artifact.id,
          value,
        });
        this.event(
          state,
          step.id,
          step.type + ".result",
          step.title,
          { operationId: op.id, sample: index + 1, passed, artifactId: artifact.id },
          attempt.id,
        );
        if (!passed) {
          op.status = "failed";
          throw Error("Observation threshold failed");
        }
        if (index + 1 < samples)
          await delay(Number(step.config.intervalSeconds || 1) * 1000, undefined, { signal });
      }
      op.status = "succeeded";
      op.endedAt = new Date().toISOString();
      this.event(
        state,
        step.id,
        "operation.completed",
        step.title,
        { operationId: op.id },
        attempt.id,
      );
      return output;
    } catch (error) {
      if (op.status === "running") op.status = "unknown";
      op.error = (error as Error).message;
      op.endedAt = new Date().toISOString();
      this.event(
        state,
        step.id,
        "operation." + op.status,
        op.error,
        { operationId: op.id, externalRef: op.externalRef },
        attempt.id,
      );
      throw error;
    }
  }
  async reconcile(
    id: string,
    operationId: string,
    input: { expectedRevision: number; idempotencyKey: string; actor: string },
  ) {
    const state = this.storage.get(id),
      op = state?.operations?.find((o) => o.id === operationId);
    if (!state || !op?.externalRef || !op.pollArgv)
      throw Error("Only existing remote jobs with a poll command can be reconciled");
    if (!terminals.has(state.status))
      throw Error("Wait for the active run to stop before reconciling");
    const saved = this.storage.db
      .prepare("SELECT hash,result_json FROM requests WHERE key=?")
      .get("reconcile:" + input.idempotencyKey) as
      | { hash: string; result_json: string }
      | undefined;
    if (saved) {
      if (saved.hash !== digest({ id, operationId, ...input })) throw Error("Idempotency conflict");
      return JSON.parse(saved.result_json);
    }
    if (state.revision !== input.expectedRevision)
      throw Object.assign(Error("Operation revision conflict"), { status: 409 });
    const argv = op.pollArgv.map((a) => a.replaceAll("{jobId}", op.externalRef!));
    const result = await this.processes.run(id, argv, {
      cwd: state.worktree!,
      timeoutMs: 30000,
      envNames: op.environment.envNames,
      attemptId: op.attemptId,
    });
    this.processArtifact(state, undefined, result.log);
    const artifact = this.artifact(state, undefined, "reconciliation", JSON.stringify(result));
    if (result.error) throw Error("Reconciliation status is unavailable");
    const remote = RemoteResult.parse(JSON.parse(result.stdout));
    if (remote.id !== op.externalRef) throw Error("Remote job identity mismatch");
    return this.storage.idempotent(
      "reconcile:" + input.idempotencyKey,
      { id, operationId, ...input },
      () => {
        if (this.storage.get(id)?.revision !== input.expectedRevision)
          throw Object.assign(Error("Operation revision conflict"), { status: 409 });
        op.status = ["running", "queued"].includes(remote.status)
          ? "unknown"
          : (remote.status as OperationDef["status"]);
        op.reconciledAt = new Date().toISOString();
        op.artifactIds.push(artifact.id);
        this.storage.commit(state, {
          step: op.stepId,
          type: "operation.reconciled",
          message: "Existing external job reconciled by " + input.actor,
          payload: { operationId, remote },
        });
        return { operation: op, runStatus: state.status };
      },
    );
  }
  private validateCheckPlan(input: Pick<InputDef, "criteria" | "checks" | "workflow">) {
    const checks = plannedChecks(input);
    if (input.workflow.executionMode === "react") {
      const verifier = input.workflow.agents.find((agent) => agent.id === "verifier")!;
      if (checks.some((check) => !this.allowedCommand(verifier, check.command)))
        throw Error("Check command exceeds the frozen verifier Bot allowlist");
    }
    if (new Set(checks.map((c) => c.id)).size !== checks.length)
      throw Error("Check IDs must be unique");
    const ids = new Set(input.criteria.map((c) => c.id));
    for (const check of checks) {
      if (
        new Set(check.criterionIds).size !== check.criterionIds.length ||
        check.criterionIds.some((id) => !ids.has(id))
      )
        throw Error("Check coverage must reference unique, known criterion IDs");
    }
  }
  private validateControls(steps: StepDef[], criteria: InputDef["criteria"]) {
    for (const step of steps)
      if (["control.branch", "control.repeat"].includes(step.type)) {
        const condition = ControlCondition.parse(step.config.condition);
        if (!criteria.some((c) => c.id === condition.criterionId))
          throw Error(
            "Control condition references an unknown acceptance criterion: " +
              condition.criterionId,
          );
      }
  }
  private async condition(state: RunState, value: unknown) {
    const condition = ControlCondition.parse(value);
    let freshness: "current" | "changed" | "unknown" = "current";
    try {
      this.validateEvidenceArtifacts(state);
      if (!state.checkSnapshot) freshness = "unknown";
      else if (state.checkSnapshot !== (await this.repository.snapshot(state.id, state.worktree!)))
        freshness = "changed";
    } catch {
      freshness = "unknown";
    }
    const actual =
      assess(state, freshness).find((a) => a.criterionId === condition.criterionId)?.outcome ||
      "review";
    return {
      criterionId: condition.criterionId,
      actual,
      expected: condition.outcome,
      freshness,
      matches: actual === condition.outcome,
    };
  }
  private async parallel(state: RunState, step: StepDef, parent: Attempt, signal: AbortSignal) {
    const config = ParallelConfig.parse(step.config),
      controller = new AbortController(),
      results: string[] = [],
      previousPlan = state.plan;
    const cancel = () => controller.abort(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    let next = 0;
    const work = async () => {
      while (!controller.signal.aborted && next < config.branches.length) {
        const index = next++,
          branch = config.branches[index];
        const child: StepDef = {
          id: step.id + "__" + branch.id,
          title: branch.title,
          type: "ai.analysis",
          agentId: branch.agentId,
          config: { prompt: branch.prompt },
          capabilityProfile: "read-only",
          dependsOn: step.dependsOn,
        };
        const attempt: Attempt = {
          id: "attempt-" + randomUUID(),
          stepId: child.id,
          attemptNo: parent.attemptNo,
          status: "running",
          startedAt: new Date().toISOString(),
          endedAt: null,
          inputRefs: [...parent.inputRefs],
          outputRefs: [],
        };
        state.attempts.push(attempt);
        this.event(
          state,
          child.id,
          "step.started",
          child.title,
          { parallelStepId: step.id },
          attempt.id,
        );
        try {
          const result = await this.aiStep(state, child, attempt, controller.signal);
          if (result === null)
            throw Error("Parallel read-only branches cannot wait for side-effect approval");
          results[index] = result;
          attempt.status = "succeeded";
          attempt.endedAt = new Date().toISOString();
          parent.outputRefs.push(...attempt.outputRefs);
          this.event(
            state,
            child.id,
            "step.completed",
            child.title,
            { parallelStepId: step.id },
            attempt.id,
          );
        } catch (error) {
          attempt.status = controller.signal.aborted ? "cancelled" : "failed";
          attempt.endedAt = new Date().toISOString();
          attempt.error = (error as Error).message;
          controller.abort(error);
          throw error;
        }
      }
    };
    try {
      const completed = await Promise.allSettled(Array.from({ length: config.concurrency }, work));
      const failed = completed.find((result) => result.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
      if (controller.signal.aborted) throw controller.signal.reason || Error("Cancelled");
      for (const [index, branch] of config.branches.entries())
        state.outputs[step.id + "__" + branch.id] = results[index];
      const joined = config.branches
        .map((branch, index) => "## " + branch.title + "\n" + results[index])
        .join("\n\n");
      state.plan = previousPlan + "\n\n" + joined;
      this.artifact(state, parent, "parallel-analysis", joined);
      return joined;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  private recordPath(state: RunState, step: StepDef, attempt: Attempt) {
    this.event(
      state,
      step.id,
      "path.recorded",
      "Recorded effective executed step",
      {
        definition: structuredClone(step),
        artifactIds: [...attempt.outputRefs],
        approvalIds: state.approvals
          .filter(
            (a) =>
              a.status === "approved" &&
              (a.attemptId === attempt.id ||
                state.events.some(
                  (e) =>
                    e.type === "approval.requested" &&
                    (e.payload as { approvalId?: string; spec?: { repair?: StepDef } })
                      ?.approvalId === a.id &&
                    (e.payload as { spec?: { repair?: StepDef } })?.spec?.repair?.id === step.id,
                )),
          )
          .map((a) => a.id),
      },
      attempt.id,
    );
  }
  private finishDetour(state: RunState, gate?: string) {
    const current = state.detours?.at(-1);
    if (!current || current.endedAt) return;
    current.endedAt = new Date().toISOString();
    current.durationMs = Math.max(0, Date.parse(current.endedAt) - Date.parse(current.startedAt));
    if (gate) current.endedAtGate = gate;
    const { number, cap, reentryStepId, reason, durationMs } = current;
    this.event(
      state,
      current.triggerStepId,
      "detour.completed",
      "Declared detour reached " + (gate ? "gate " + gate : "verification"),
      { number, cap, reentryStepId, reason, durationMs },
    );
  }
  private async decide(state: RunState, signal: AbortSignal) {
    const before = await this.repository.snapshot(state.id, state.worktree!);
    if (state.checkSnapshot && before !== state.checkSnapshot)
      throw Error("ReAct evidence is stale");
    this.validateEvidenceArtifacts(state);
    const assessments = assess(state);
    const verdict = outcome(state, assessments);
    const progress = progressDigest(state, before, assessments);
    const repeat = repeatedAssignment(state, progress);
    this.event(state, "workflow", "react.observed", verdict, {
      progress,
      snapshot: before,
      round: state.cursor,
    });
    if (repeat)
      this.event(
        state,
        "workflow",
        "react.repeated",
        "Repeated assignment without a change in checkout, evidence or acceptance",
        repeat,
      );
    const pending = pendingObservations(state, assessments);
    if (pending.length) {
      const message =
        "Record human evidence for " +
        pending.map(({ criterionId, method }) => criterionId + " (" + method + ")").join(", ") +
        " on the checked snapshot.";
      state.limitations.push(message);
      this.event(state, "workflow", "react.human_required", message, { pending, snapshot: before });
      return;
    }
    if (state.cursor >= maxAssignments && verdict !== "pass") {
      state.limitations.push("ReAct assignment limit reached; human review required.");
      this.event(state, "workflow", "react.exhausted", "Assignment limit reached");
      return;
    }
    const { agent, prompt, schema, parse } = dispatchRequest(state, verdict, assessments);
    const attemptId = "dispatch-" + randomUUID();
    const attemptDir = join(this.storage.root, "runs", state.id, "attempts", attemptId);
    const result = await this.ai.run({
      runId: state.id,
      attemptId,
      cwd: attemptDir,
      attemptDir,
      agent,
      gatewayTools: [],
      prompt,
      schema,
      signal,
      write: false,
      commands: [],
      servers: [],
      onEvent: (type, message, payload) => this.event(state, "workflow", type, message, payload),
    });
    signal.throwIfAborted();
    this.processArtifact(state, undefined, result.processLog);
    this.artifact(state, undefined, "runtime", result.raw);
    if (before !== (await this.repository.snapshot(state.id, state.worktree!)))
      throw Error("Read-only main Agent modified the checkout");
    const decision = parse(result.text);
    const target = decision.target;
    this.event(
      state,
      "workflow",
      "react.decision",
      (target ? (target.agentId || target.type) + " · " + target.title : decision.action) +
        ": " +
        decision.reason,
      {
        action: decision.action,
        target: target?.id,
        bot: target?.agentId,
        reason: decision.reason,
      },
    );
    if (target) state.plan = target.agentId + " · " + target.title + "\n\n" + decision.reason;
    if (decision.action === "stop") state.limitations.push(decision.reason);
    return target;
  }
  private async verificationDetour(
    state: RunState,
    step: StepDef,
    attempt: Attempt,
  ): Promise<number | null | undefined> {
    const policy = state.input.workflow.detourPolicy!;
    const steps = state.input.workflow.steps;
    const from = steps.findIndex((s) => s.id === policy.fromStepId);
    const to = steps.findIndex((s) => s.id === policy.toStepId);
    const trigger = steps.findIndex((s, i) => i >= to && s.type === "ai.verification");
    if (state.cursor !== trigger) return undefined;
    const previous = state.detours?.at(-1);
    if (previous && !previous.returned) {
      this.finishDetour(state);
      previous.returned = true;
    }
    if (state.detourExhausted) {
      if (
        !(await this.ensureApproval(
          state,
          step,
          attempt,
          "Detour cap reached — review before stopping",
          { policy, count: state.detours?.length, review: state.review },
        ))
      )
        return null;
      return steps.length;
    }
    const decision = state.review?.detour;
    if (
      !decision?.retryable ||
      state.review?.outcome !== "fail" ||
      outcome(state, assess(state)) === "pass"
    )
      return undefined;
    this.validateEvidenceArtifacts(state);
    const reentry = steps.findIndex((s) => s.id === decision?.reentryStepId);
    if (decision && (reentry < from || reentry > to || steps[reentry]?.type === "human.approval")) {
      state.limitations.push(
        "Verifier requested re-entry outside the declared detour window; no steps were repeated.",
      );
      this.event(
        state,
        step.id,
        "detour.rejected",
        "Re-entry outside declared window",
        { decision, policy },
        attempt.id,
      );
      return undefined;
    }
    state.detours ||= [];
    if (state.detours.length >= policy.maxDetours) {
      state.detourExhausted = true;
      this.event(
        state,
        step.id,
        "detour.exhausted",
        "Detour cap reached; stop at a human review gate",
        { cap: policy.maxDetours },
        attempt.id,
      );
      if (
        !(await this.ensureApproval(
          state,
          step,
          attempt,
          "Detour cap reached — review before stopping",
          { policy, count: state.detours.length, review: state.review },
        ))
      )
        return null;
      return steps.length;
    }
    if (!decision) return undefined;
    const record = {
      number: state.detours.length + 1,
      cap: policy.maxDetours,
      reentryStepId: decision.reentryStepId,
      triggerStepId: step.id,
      triggerAttemptId: attempt.id,
      reason: decision.reason,
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationMs: 0,
      artifactIds: [...(state.reviewArtifactIds || [])],
      returned: false,
      pendingGateIds: steps
        .slice(from, reentry)
        .filter((s) => s.type === "human.approval")
        .map((s) => s.id),
    };
    state.detours.push(record);
    this.event(
      state,
      step.id,
      "detour.started",
      decision.reason,
      {
        number: record.number,
        cap: record.cap,
        reentryStepId: record.reentryStepId,
        reason: record.reason,
        durationMs: 0,
      },
      attempt.id,
    );
    for (const target of steps.slice(reentry, trigger + 1)) delete state.outputs[target.id];
    state.verifiedSnapshot = null;
    return record.pendingGateIds.length
      ? steps.findIndex((s) => s.id === record.pendingGateIds[0])
      : reentry;
  }
  private async execute(state: RunState, signal: AbortSignal) {
    if (!state.worktree) {
      state.status = "running";
      this.event(
        state,
        "workflow",
        "checkout.started",
        "Creating isolated checkout at confirmed commit",
      );
      state.worktree = await this.repository.checkout(
        state.id,
        state.repoRoot,
        state.baseCommit,
        signal,
      );
      state.checkout = {
        id: "checkout-" + randomUUID(),
        projectId: state.projectId,
        runId: state.id,
        resolvedCommit: state.baseCommit,
        worktreePath: state.worktree,
      };
      this.event(state, "workflow", "checkout.completed", "Checkout created", state.checkout);
    }
    state.status = "running";
    const react = state.input.workflow.executionMode === "react";
    if (react && state.input.workflow.steps.length)
      throw Error("Start a new run to use autonomous ReAct instead of a legacy step plan");
    while (react || state.cursor < state.input.workflow.steps.length) {
      signal.throwIfAborted();
      // Resume exactly the approved assignment, never ask the planner to recreate it.
      const declared = react
        ? (state.attempts.find((a) => a.status === "waiting")?.definition ??
          (await this.decide(state, signal)))
        : state.input.workflow.steps[state.cursor];
      if (!declared) break;
      const cycle = state.detours?.at(-1);
      const inDetour = cycle && !cycle.returned;
      const step =
        inDetour && declared.type === "ai.implementation"
          ? {
              ...declared,
              config: {
                ...declared.config,
                prompt: `${String(declared.config.prompt || "")}\nRecorded retryable verification failure: ${cycle.reason}. Repair only within this step's original agent and worktree boundaries.`,
              },
            }
          : declared;
      let attempt = state.attempts.find((a) => a.stepId === step.id && a.status === "waiting");
      if (!attempt) {
        attempt = {
          id: "attempt-" + randomUUID(),
          definition: structuredClone(step),
          detourNumber: inDetour ? cycle.number : undefined,
          stepId: step.id,
          attemptNo: state.attempts.filter((a) => a.stepId === step.id).length + 1,
          status: "running",
          startedAt: new Date().toISOString(),
          endedAt: null,
          inputRefs: step.dependsOn.length
            ? state.attempts
                .filter((a) => step.dependsOn.includes(a.stepId))
                .flatMap((a) => a.outputRefs)
            : state.artifacts.map((a) => a.id),
          outputRefs: [],
        };
        state.attempts.push(attempt);
        if (react && step.agentId && step.type !== "human.approval")
          this.event(
            state,
            step.id,
            "react.dispatched",
            step.agentId + " · " + step.title,
            { bot: step.agentId, type: step.type },
            attempt.id,
          );
      } else attempt.status = "running";
      this.event(
        state,
        step.id,
        "step.started",
        step.title,
        { definition: attempt.definition || step, detourNumber: attempt.detourNumber },
        attempt.id,
      );
      if (react && ["ai.implementation", "command.check"].includes(step.type)) {
        if (
          !(await this.ensureApproval(state, step, attempt, step.agentId + " · " + step.title, {
            step,
            criteria: state.input.criteria,
            checks: state.input.checks,
            plan: state.plan,
          }))
        )
          return;
        state.review = undefined;
        state.reviewArtifactIds = [];
        state.verifiedSnapshot = null;
      }
      if (inDetour && ["ai.implementation", "command.check"].includes(step.type)) {
        if (
          !(await this.ensureApproval(
            state,
            step,
            attempt,
            "Approve detour operation · " + cycle.number,
            {
              detour: cycle.number,
              step,
              criteria: state.input.criteria,
              checks: state.input.checks,
              diagnosis: cycle.reason,
            },
          ))
        )
          return;
      }
      for (const dependency of step.dependsOn)
        if (!state.attempts.some((a) => a.stepId === dependency && a.status === "succeeded"))
          throw Error("Required input did not execute: " + dependency);
      let nextCursor = state.cursor + 1;
      let output: string | null = "";
      if (step.type === "control.branch" || step.type === "control.repeat") {
        const condition = await this.condition(state, step.config.condition);
        if (step.type === "control.branch") {
          const config = BranchConfig.parse(step.config),
            target = condition.matches ? config.thenStepId : config.elseStepId;
          nextCursor = state.input.workflow.steps.findIndex((s) => s.id === target);
          for (const skipped of state.input.workflow.steps.slice(state.cursor + 1, nextCursor))
            this.event(
              state,
              skipped.id,
              "step.skipped",
              "Declared branch selected " + target,
              { definition: skipped, decisionAttemptId: attempt.id },
              attempt.id,
            );
          output = JSON.stringify({ ...condition, target });
        } else {
          const config = RepeatConfig.parse(step.config),
            repeat = condition.matches && attempt.attemptNo < config.maxIterations;
          if (repeat)
            nextCursor = state.input.workflow.steps.findIndex((s) => s.id === config.targetStepId);
          output = JSON.stringify({
            ...condition,
            iteration: attempt.attemptNo,
            repeat,
            maxIterations: config.maxIterations,
          });
        }
        this.event(state, step.id, "control.decision", output, JSON.parse(output), attempt.id);
        this.artifact(state, attempt, "control", output);
      } else if (step.type === "control.parallel") {
        output = await this.parallel(state, step, attempt, signal);
      } else if (step.type === "human.approval") {
        if (
          !(await this.ensureApproval(
            state,
            step,
            attempt,
            String(step.config.reason || "Review plan and proposed operations"),
            { plan: state.plan, criteria: state.input.criteria },
          ))
        )
          return;
        output = "Approved";
      } else if (step.type.startsWith("ai.")) {
        const resumingRepair =
          step.type === "ai.verification" &&
          state.approvals.some((approval) => approval.attemptId === attempt.id);
        if (resumingRepair && attempt.pathRecorded) output = state.outputs[step.id];
        else output = await this.aiStep(state, step, attempt, signal);
        if (
          output !== null &&
          step.type === "ai.verification" &&
          !state.input.workflow.detourPolicy &&
          !state.input.workflow.executionMode
        ) {
          if (!attempt.pathRecorded) {
            this.recordPath(state, step, attempt);
            attempt.pathRecorded = true;
          }
          output = await this.repairReview(state, step, attempt, signal);
        }
      } else if (step.type === "command.run")
        output = await this.command(state, step, attempt, signal);
      else if (step.type === "command.check")
        output = await this.checks(state, step, attempt, signal);
      else if (step.type === "skill.run")
        output = await this.runSkill(state, step, attempt, String(step.config.skillId), signal);
      else if (step.type === "mcp.call")
        output = await this.mcpCall(
          state,
          step,
          attempt,
          String(step.config.serverId),
          String(step.config.tool),
          (step.config.arguments || {}) as Record<string, unknown>,
          signal,
        );
      else if (step.type === "artifact.summary") {
        let summaryFreshness: "current" | "changed" | "unknown" = "current";
        try {
          this.validateEvidenceArtifacts(state);
          if (!state.checkSnapshot) summaryFreshness = "unknown";
          else if (
            state.checkSnapshot !== (await this.repository.snapshot(state.id, state.worktree!))
          )
            summaryFreshness = "changed";
        } catch {
          summaryFreshness = "unknown";
        }
        state.assessments = assess(state, summaryFreshness);
        const narrative =
          step.agentId && usesReactTools(state.input.workflow, step)
            ? await this.aiStep(state, step, attempt, signal)
            : undefined;
        if (narrative === null) return;
        output = [
          `# Delivery: ${state.input.task}`,
          ``,
          `Workflow: ${state.input.workflow.name} · revision ${state.input.workflow.revision}`,
          `Base commit: ${state.baseCommit}`,
          `Checkout: ${state.worktree}`,
          ...(narrative ? ["", "## Bot summary", narrative] : []),
          ``,
          `## Acceptance`,
          ...state.assessments.map((a) => `- **${a.criterionId}: ${a.outcome}** — ${a.reason}`),
          ``,
          `## Recorded changes`,
          ...state.artifacts
            .filter((a) => a.kind === "diff")
            .map(
              (a) =>
                `- [${a.id}](/api/v1/runs/${state.id}/artifacts/${a.id}) · SHA-256 ${a.digest}`,
            ),
          ``,
          `## Evidence`,
          ...state.evidence.map(
            (e) =>
              `- ${e.criterionId}: ${JSON.stringify(e.argv)} · exit ${e.exitCode ?? "unknown"} · ${e.artifactIds.join(", ")}`,
          ),
          ``,
          `## Review findings`,
          ...(state.review?.findings || []).map(
            (finding) =>
              `- ${finding.id} [${finding.severity}, ${finding.resolved ? "resolved" : "unresolved"}]: ${finding.summary} (${finding.evidenceIds.join(", ") || "no evidence IDs"})`,
          ),
          ``,
          `## Limits and unverified scope`,
          ...state.limitations.map((l) => "- " + l),
          ``,
          `External operations: ${state.operations.map((o) => o.type + ": " + o.status).join(", ") || "none"}`,
          ``,
          "Publication is never inferred from a local verification result.",
        ].join("\n");
        this.artifact(state, attempt, "delivery", output);
      } else output = await this.external(state, step, attempt, signal);
      if (output === null) return;
      if (signal.aborted) throw Error("Cancelled");
      state.outputs[step.id] = output;
      if (!attempt.pathRecorded) {
        this.recordPath(state, step, attempt);
        attempt.pathRecorded = true;
      }
      if (inDetour && step.type === "human.approval" && cycle.pendingGateIds?.[0] === step.id) {
        cycle.pendingGateIds.shift();
        nextCursor = state.input.workflow.steps.findIndex(
          (s) => s.id === (cycle.pendingGateIds?.[0] || cycle.reentryStepId),
        );
      }
      if (step.type === "ai.verification" && state.input.workflow.detourPolicy) {
        const target = await this.verificationDetour(state, step, attempt);
        if (target === null) return;
        if (target !== undefined) nextCursor = target;
      }
      attempt.status = "succeeded";
      attempt.endedAt = new Date().toISOString();
      state.cursor = nextCursor;
      this.event(state, step.id, "step.completed", step.title, undefined, attempt.id);
    }
    if (
      state.checkSnapshot &&
      state.checkSnapshot !== (await this.repository.snapshot(state.id, state.worktree!))
    ) {
      state.checkSnapshot = null;
      state.verifiedSnapshot = null;
      state.limitations.push(
        "The checkout changed after its verification; existing evidence no longer applies.",
      );
    }
    try {
      this.validateEvidenceArtifacts(state);
    } catch {
      state.checkSnapshot = null;
      state.verifiedSnapshot = null;
      state.limitations.push("Evidence artifact integrity could not be confirmed at completion.");
    }
    state.assessments = assess(state);
    state.outcome = outcome(state, state.assessments);
    state.status = "completed";
    state.endedAt = new Date().toISOString();
    this.event(state, "workflow", "run.completed", "Run ended with " + state.outcome, {
      outcome: state.outcome,
    });
  }
  /** A human observation never resumes execution or changes frozen inputs or historical verdicts. */
  async accept(id: string, value: z.infer<typeof HumanAcceptance>) {
    const input = HumanAcceptance.parse(value);
    const state = this.storage.get(id);
    if (state?.status !== "completed" || !state.worktree)
      throw Error("Accept only completed runs with an accessible checkout");
    const actual = await this.repository.snapshot(id, state.worktree);
    return this.storage.idempotent("acceptance:" + input.idempotencyKey, { id, ...input }, () => {
      if (
        this.storage.get(id)?.revision !== input.expectedRevision ||
        state.inputHash !== input.inputHash ||
        actual !== input.expectedSnapshot
      )
        throw Object.assign(
          Error("Acceptance context changed; reload and inspect the current checkout"),
          { status: 409 },
        );
      const criterion = state.input.criteria.find((c) => c.id === input.criterionId);
      if (!criterion || criterion.scope === "project")
        throw Error("Choose a task acceptance condition");
      if (state.checkSnapshot && state.checkSnapshot !== actual)
        throw Error("Command evidence is stale; use a newly confirmed Run");
      this.validateEvidenceArtifacts(state);
      if (!state.checkSnapshot) state.checkSnapshot = actual;
      state.manualAssessments ||= [];
      state.manualAssessments.push({
        criterionId: input.criterionId,
        outcome: input.outcome,
        reason: input.reason,
        actor: input.actor,
        snapshotId: actual,
        inputHash: state.inputHash,
        at: new Date().toISOString(),
      });
      this.storage.commit(state, {
        step: "verification",
        type: "acceptance.recorded",
        message: "Operator observation recorded; no commands executed",
        payload: state.manualAssessments.at(-1),
      });
      return { id, revision: state.revision };
    });
  }
  annotate(
    id: string,
    value: {
      expectedRevision: number;
      humanMinutes: number | null;
      reuse: unknown;
      actor: string;
      idempotencyKey: string;
    },
  ) {
    const state = this.storage.get(id);
    if (!state || !terminals.has(state.status))
      throw Error("Record human effort after the run ends");
    const input = { id, ...value };
    return this.storage.idempotent("annotation:" + value.idempotencyKey, input, () => {
      if (this.storage.get(id)?.revision !== value.expectedRevision)
        throw Object.assign(Error("Run revision conflict"), { status: 409 });
      if (value.reuse && !state.input.workflow.provenance)
        throw Error("Independent reuse needs a recorded workflow copy origin");
      const previous = state.annotations || null;
      state.annotations = AnnotationsSchema.parse({
        humanMinutes: value.humanMinutes,
        reuse: value.reuse,
        declaredBy: value.actor,
        declaredAt: new Date().toISOString(),
      });
      this.storage.commit(state, {
        step: "workflow",
        type: "annotation.updated",
        message: "Operator-declared effort and reuse metadata recorded",
        payload: { previous, current: state.annotations, source: "user_declared" },
      });
      return { id, revision: state.revision, annotations: state.annotations };
    });
  }
  async decision(
    id: string,
    value: {
      approvalId: string;
      decision: "approve" | "reject";
      expectedRevision: number;
      operationDigest: string;
      actor: string;
      comment?: string;
      idempotencyKey: string;
    },
  ) {
    const state = this.storage.get(id);
    if (!state) throw Error("Run not found");
    const approval = state.approvals.find((a) => a.id === value.approvalId);
    if (!approval) throw Error("Approval not found");
    const prior = this.storage.db
      .prepare("SELECT hash,result_json FROM requests WHERE key=?")
      .get("decision:" + value.idempotencyKey) as { hash: string; result_json: string } | undefined;
    if (prior) {
      if (prior.hash !== digest(value))
        throw Object.assign(Error("Idempotency conflict"), { status: 409 });
      return JSON.parse(prior.result_json);
    }
    if (
      state.status !== "awaiting_approval" ||
      state.revision !== value.expectedRevision ||
      approval.status !== "pending" ||
      approval.operationDigest !== value.operationDigest
    )
      throw Object.assign(Error("Approval is no longer current"), { status: 409 });
    const current = await this.repository.snapshot(id, state.worktree!);
    if (current !== approval.snapshotId) {
      approval.status = "invalidated";
      state.status = "completed";
      state.outcome = "review";
      state.endedAt = new Date().toISOString();
      const attempt = state.attempts.find((a) => a.id === approval.attemptId);
      if (attempt) {
        attempt.status = "interrupted";
        attempt.endedAt = state.endedAt;
        attempt.terminationReason = "context_changed";
      }
      this.event(
        state,
        approval.stepId,
        "approval.invalidated",
        "Checkout changed while waiting. Start a newly confirmed Run.",
      );
      throw Object.assign(Error("Approval snapshot changed"), { status: 409 });
    }
    const result = this.storage.idempotent("decision:" + value.idempotencyKey, value, () => {
      const current = this.storage.get(id);
      if (
        current?.revision !== value.expectedRevision ||
        current.approvals.find((a) => a.id === value.approvalId)?.status !== "pending"
      )
        throw Object.assign(Error("Approval revision conflict"), { status: 409 });
      approval.status = value.decision === "approve" ? "approved" : "rejected";
      approval.actor = value.actor;
      approval.comment = value.comment;
      approval.decisionAt = new Date().toISOString();
      if (value.decision === "reject") {
        state.status = "cancelled";
        state.endedAt = approval.decisionAt;
        const attempt = state.attempts.find((a) => a.id === approval.attemptId);
        if (attempt) {
          attempt.status = "cancelled";
          attempt.endedAt = approval.decisionAt;
          attempt.terminationReason = "approval_rejected";
        }
      } else state.status = "queued";
      this.event(
        state,
        approval.stepId,
        "approval." + approval.status,
        value.comment || `Human ${value.decision}`,
      );
      return { id, status: state.status };
    });
    if (value.decision === "approve") this.launch(state);
    return result;
  }
  async cancel(id: string, key: string) {
    const state = this.active.get(id)?.state || this.pending.get(id) || this.storage.get(id);
    if (!state) throw Error("Run not found");
    if (terminals.has(state.status)) {
      this.storage.idempotent("cancel:" + key, { id }, () => ({ id, status: state.status }));
      return { id, status: state.status };
    }
    const result = this.storage.idempotent("cancel:" + key, { id }, () => ({
      id,
      status: "cancelling",
    }));
    this.pending.delete(id);
    state.status = "cancelling";
    this.storage.commit(state, {
      step: "workflow",
      type: "run.cancelling",
      message: "Terminating owned processes and collecting exit status.",
    });
    const job = this.active.get(id);
    if (job) {
      job.controller.abort(Error("Cancelled by user"));
      await job.promise;
    } else {
      state.status = "cancelled";
      state.endedAt = new Date().toISOString();
      for (const a of state.attempts)
        if (a.status === "waiting") {
          a.status = "cancelled";
          a.endedAt = state.endedAt;
          a.terminationReason = "cancelled";
        }
      this.storage.commit(state, {
        step: "workflow",
        type: "run.cancelled",
        message: "Paused run cancelled; no later step executed.",
      });
    }
    return { ...result, status: state.status };
  }
  async view(id: string) {
    const state = this.storage.get(id);
    if (!state) throw Object.assign(Error("Run not found"), { status: 404 });
    let freshness: "current" | "changed" | "unknown" | "not_applicable" =
      state.outcome === "pass" || state.evidence.length ? "current" : "not_applicable";
    if (
      state.evidence.length ||
      state.review ||
      state.manualAssessments?.length ||
      state.outcome === "pass"
    ) {
      try {
        this.validateEvidenceArtifacts(state);
        if (!state.worktree || !state.checkSnapshot) freshness = "unknown";
        else if ((await this.repository.snapshot(state.id, state.worktree)) !== state.checkSnapshot)
          freshness = "changed";
        else freshness = "current";
      } catch {
        freshness = "unknown";
      }
    }
    const assessments = assess(state, freshness),
      currentOutcome =
        terminals.has(state.status) && state.status === "completed"
          ? outcome(state, assessments)
          : null;
    return {
      ...state,
      acceptanceSnapshot:
        state.status === "completed" && state.worktree
          ? await this.repository.snapshot(state.id, state.worktree).catch(() => null)
          : null,
      historicalOutcome: state.outcome,
      currentOutcome,
      freshness,
      currentAssessments: assessments,
    };
  }
  async close() {
    this.closing = true;
    for (const state of this.pending.values()) {
      state.status = "interrupted";
      state.endedAt = new Date().toISOString();
      for (const attempt of state.attempts)
        if (["running", "waiting"].includes(attempt.status)) {
          attempt.status = "interrupted";
          attempt.endedAt = state.endedAt;
          attempt.terminationReason = "service_shutdown";
        }
      this.storage.commit(state, {
        step: "workflow",
        type: "run.interrupted",
        message: "Service stopped while queued; create a newly confirmed Run.",
      });
    }
    this.pending.clear();
    for (const job of this.active.values()) job.controller.abort(Error("Service shutting down"));
    await Promise.allSettled([...this.active.values()].map((j) => j.promise));
    this.processes.close();
    await this.mcp.close();
  }
}
