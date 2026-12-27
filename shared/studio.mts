/**
 * 工作台编辑与配置契约：复用执行侧智能体定义，保留表单草稿和 UI 状态。
 * 注释描述字段语义；跨记录约束与实际执行权限仍由领域服务校验。
 */
import { z } from "zod";
import { WorkflowOrigin } from "./annotations.mts";
import {
  Agent as AgentSchema,
  Criterion,
  McpServer,
  PlannedCheck,
  Skill as SkillSchema,
  Step,
} from "./contracts.mts";
import { DetourPolicy } from "./detours.mts";

export { DetourPolicy };

import { Environment } from "./delivery.mts";
import { ProjectRunDefaults } from "./project-options.mts";

export { AgentSchema, SkillSchema };
/** 工作台编辑模型；operation 在编译时映射为执行契约的 Step.type。 */
export const StepSchema = z.object({
  /** 稳定标识，用于关联记录；不承载执行行为。 */
  id: z.string(),
  /** 面向用户展示的名称。 */
  name: z.string().min(1),
  /** 绑定智能体的标识；非 AI 步骤可按执行契约省略。 */
  agentId: z.string(),
  /** 工作台选择的操作名，编译为执行侧 Step.type。 */
  operation: z.enum([
    "approval",
    "analysis",
    "planning",
    "implementation",
    "testgen",
    "verification",
    "summary",
    "mcp",
    "skill",
    "command",
    "ci",
    "deploy",
    "release",
    "observe",
    "branch",
    "repeat",
    "parallel-analysis",
  ]),
  /** 对用途、步骤要求或验收条件的文字说明。 */
  description: z.string(),
  /** 声明的输出名称，不表示相应产物已经生成。 */
  produces: z.string(),
  /** 工作台展示的输入声明。 */
  inputs: z.array(z.string()),
  /** 声明的步骤时间预算，单位为分钟。 */
  budget: z.number().positive(),
  /** 是否在编译后的相应步骤边界插入人工关卡。 */
  gate: z.boolean(),
  /** 命令检查是否并发执行；不是任意写入步骤的并发许可。 */
  parallel: z.boolean(),
  /** 工作台声明此步骤产出与验收条件的对应关系。 */
  conditionMapped: z.boolean(),
  /** 步骤专属参数；执行编译器按类型拒绝未知配置键。 */
  config: z.record(z.string(), z.unknown()).default({}),
});
/** 可编辑工作流定义；保存新版本后，已有 Run 仍使用冻结的执行契约。 */
export const FlowSchema = z.object({
  lifecycle: z.enum(["draft", "promoted"]).optional(),
  adoptedFromRunId: z.string().optional(),
  react: z.boolean().optional(),
  acceptanceTemplate: z.array(Criterion).optional(),
  checkTemplate: z.array(PlannedCheck).optional(),
  executionTemplate: z.array(Step).min(1).max(60).optional(),
  detourPolicy: DetourPolicy.optional(),
  /** 最近一次显式保存定义的时间；旧数据不推测时间。 */
  updatedAt: z.string().datetime().optional(),
  provenance: WorkflowOrigin.optional(),
  /** 稳定标识，用于关联记录；不承载执行行为。 */
  id: z.string(),
  /** 面向用户展示的名称。 */
  name: z.string().min(1),
  /** 定义或数据格式版本，具体含义由所属模型确定。 */
  version: z.number().int().positive(),
  /** 项目来源或定义来源；与运行时 checkout 分开记录。 */
  source: z.string(),
  /** 对用途、步骤要求或验收条件的文字说明。 */
  description: z.string(),
  /** 按执行顺序排列的步骤定义。 */
  steps: z.array(StepSchema).min(1).max(30),
  /** 归档后不再作为新工作流的活跃定义使用。 */
  archived: z.boolean().default(false),
});
/** 项目编辑表单的来源模型；允许本地路径草稿，执行前再做严格校验。 */
export const ProjectSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("local"), localPath: z.string() }).strict(),
  z
    .object({
      /** 判别联合的分支类型。 */
      kind: z.literal("remote"),
      /** 远程 Git 地址；执行时使用本机 Git 认证。 */
      remoteUrl: z.string().min(1),
      /** Git 服务商标记，generic 用于其他兼容 Git 的服务。 */
      provider: z.enum(["github", "gitlab", "generic"]),
      /** 预览时解析并固定的分支、标签或提交引用。 */
      defaultRef: z.string().min(1),
    })
    .strict(),
]);
/** 工作台项目配置；不包含具体运行的工作树、解析后提交或执行状态。 */
export const ProjectSchema = z.object({
  /** 稳定标识，用于关联记录；不承载执行行为。 */
  id: z.string(),
  /** 面向用户展示的名称。 */
  name: z.string().min(1),
  /** 项目来源或定义来源；与运行时 checkout 分开记录。 */
  source: ProjectSourceSchema,
  /** 迁移前的项目标识，用于保留旧配置关联。 */
  legacyProjectId: z.string().optional(),
  /** 侧栏置顶顺序；不参与冻结的执行输入。 */
  pinned: z.boolean().optional(),
  /** 归档后仅保留历史入口，不再出现在新运行的项目选择中。 */
  archived: z.boolean().optional(),
  runDefaults: ProjectRunDefaults.optional(),
});
/** 工作台配置快照；服务端持久化版本与此处的数据格式 version 分开维护。 */
export const StoreSchema = z.object({
  /** 定义或数据格式版本，具体含义由所属模型确定。 */
  version: z.literal(2),
  /** 工作台保存的工作流定义。 */
  flows: z.array(FlowSchema),
  skills: z.array(SkillSchema).default([]),
  /** 工作流绑定的智能体定义或工作台智能体配置。 */
  agents: z.array(AgentSchema),
  /** 工作台保存的逻辑项目配置。 */
  projects: z.array(ProjectSchema),
  /** 本地操作者资料，不是外部身份认证。 */
  profile: z.object({
    /** 面向用户展示的名称。 */
    name: z.string(),
    /** 可选本地资料邮箱。 */
    email: z.string(),
    /** 本地资料是否启用，不代表云端登录态。 */
    signedIn: z.boolean(),
  }),
  /** 侧栏是否收起。 */
  collapsed: z.boolean(),
  /** 工作台界面主题。 */
  theme: z.enum(["dark", "light"]).default("dark"),
  /** 工作台连接注册表，或运行启动时冻结的 MCP 服务配置。 */
  mcpServers: z.array(McpServer).default([]),
  environments: z.array(Environment).default([]),
});
/** 从共享智能体校验器推导类型，编辑器与执行器使用同一字段约定。 */
export type Agent = z.infer<typeof AgentSchema>;
/** 从工作流编辑模型推导的类型。 */
export type Flow = z.infer<typeof FlowSchema>;
/** 从步骤编辑模型推导的类型。 */
export type FlowStep = z.infer<typeof StepSchema>;
/** 从项目编辑模型推导的类型。 */
export type Project = z.infer<typeof ProjectSchema>;
/** 工作台配置的已解析类型。 */
export type Store = z.infer<typeof StoreSchema>;
