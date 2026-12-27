# Flowtory 架构设计

- 日期：2026-11-23
- 状态：架构约定与演进设计。当前实现和逐项验证见 [交付矩阵](DELIVERY.md)，不把设计图当成运行证据。
- 范围：首版本地研发闭环，以及后续发布、线上验证的兼容边界。
- 术语：[领域词汇](../CONTEXT.md)。

## 架构图总览

以下实线表示首版职责与数据关系；虚线表示后续扩展。图中模块是同一本地服务的代码边界，不要求拆成独立服务。此图描述目标架构，当前代码的过渡兼容层不作为最终领域模型。

### 模块与执行边界

```mermaid
flowchart TB
    UI[React 界面] --> API[本地 API / 应用服务]
    API --> Project[Project 管理]
    API --> Workflow[Workflow 管理与编译]
    API --> Engine[Run 执行器]
    Workflow --> Engine
    Project --> Repo[Repository Service]
    Engine --> Repo
    Repo --> Checkout[本地 Checkout / Git worktree]
    Engine --> Approval[人工审批]
    Engine --> Handler[步骤处理器]
    Handler --> Codex[Codex Adapter]
    Handler --> Command[Command Runner]
    Handler --> Verification[Verification]
    Verification --> Checks[检查 / 测试 / 独立审查]
    Checks --> Evidence[Evidence]
    Evidence --> Assessment[Assessment: Pass / Fail / Review]
    Codex --> Checkout
    Command --> Checkout
    API --> Store[(SQLite 元数据)]
    Engine --> Store
    Verification --> Store
    Handler --> Artifacts[本地产物与日志]
    Evidence --> Artifacts
    Handler -. 后续 .-> CI[远程 CI Job]
    Handler -. 后续 .-> Release[部署 / 灰度发布]
    Checks -. 后续 .-> Observe[线上观察]
```

Verification 管理验证计划、结果与判断，具体检查由步骤处理器调用工具执行；它不另建一套 Run 调度器。Evidence 属于 Verification，Artifact 则是各步骤都可以产生的通用产物。

### Project、Run 与验证数据关系

```mermaid
erDiagram
    PROJECT ||--|| PROJECT_SOURCE : has
    PROJECT ||--o{ RUN : owns
    WORKFLOW ||--|{ WORKFLOW_REVISION : versions
    WORKFLOW_REVISION ||--o{ RUN : frozen_in
    RUN ||--|| RUN_INPUT_SNAPSHOT : freezes
    RUN ||--o| CHECKOUT : creates
    RUN ||--o{ STEP_ATTEMPT : executes
    RUN ||--o{ APPROVAL : requests
    RUN ||--o{ RUN_EVENT : records
    RUN ||--|| VERIFICATION : contains
    VERIFICATION ||--o{ VERIFICATION_CHECK : plans
    VERIFICATION_CHECK }o--o{ ACCEPTANCE_CRITERION : covers
    VERIFICATION ||--o{ EVIDENCE : contains
    VERIFICATION_CHECK ||--o{ EVIDENCE : produces
    VERIFICATION ||--o{ ASSESSMENT : concludes
    ASSESSMENT }o--o{ EVIDENCE : cites
    STEP_ATTEMPT ||--o{ ARTIFACT : produces
    EVIDENCE }o--o{ ARTIFACT : references
    EVIDENCE }o--o| SNAPSHOT : applies_to

    PROJECT_SOURCE {
        string kind "local 或 remote"
        string localPath "local 来源"
        string remoteUrl "remote 来源"
        string provider "github / gitlab / generic"
        string defaultRef "remote 来源"
    }
    CHECKOUT {
        string projectId
        string runId
        string resolvedCommit
        string worktreePath
    }
    VERIFICATION {
        string runId
        string planSnapshot
        string subject
        string scope
        string status
    }
    EVIDENCE {
        string verificationId
        string checkId
        string snapshotId
        string collectedAt
    }
```

ProjectSource 是 local/remote 二选一的联合类型，图中的字段不表示必须同时存在。Run 创建时冻结来源与 commit；Checkout 是本次运行的执行副本。尚未启动或准备失败的 Run 可以没有 Checkout。历史证据若缺少快照关联，必须标明未知，不能补造有效性。

### 首版执行与验证闭环

```mermaid
flowchart LR
    Source[选择 Project 来源] --> Preview[预检并固定 commit]
    Preview --> Confirm[确认任务与命令]
    Confirm --> Freeze[冻结 Run 输入]
    Freeze --> Checkout[创建本地 Checkout]
    Checkout --> Analyze[只读分析与方案]
    Analyze --> Gate{人工审批}
    Gate -->|批准| Implement[实现修改]
    Gate -->|拒绝| End[结束并保留记录]
    Implement --> Tests[执行检查与测试]
    Tests --> Collect[收集结果与 Evidence]
    Collect --> Review[独立审查]
    Review --> Assess[Verification 汇总 Assessment]
    Assess --> Delivery[交付摘要与限制]
    Tests -->|工具异常| Error[失败 / 中断并保留记录]
    Delivery -. 后续显式授权 .-> Deploy[CI / 部署 / 灰度]
    Deploy -. 后续 .-> Observe[线上验证与观察窗口]
    Observe -. 发现问题 .-> NewRun[关联的新任务 / Run]
```

检查已执行但不通过与工具异常分开处理；缺证或失效证据保持 Review。首版失败后由用户发起新 Run，不自动重试修改。线上反馈创建新任务，不重新打开已结束的 Run。自动触发与自动修复在验证闭环可靠之后分阶段引入。

## 1. 目标与架构决策

Flowtory 将工作方法定义为 Workflow，在具体项目中创建 Run，自动推进实现与检查，在必要时请求人工判断，由 Verification 组织检查、测试、审查和证据，给出有来源和范围的验收判断。

首版采用 React + TypeScript 前端、本地 Node.js 应用服务、SQLite 元数据存储和本地产物文件。前后端发布时同源，本地服务仅监听回环地址。执行器与 API 在同一服务进程中运行，AI 工具和验收命令作为受管理子进程执行。服务端逐模块迁移到 TypeScript，不以全量语言迁移作为首个闭环的前置条件。

采用模块化单体，不引入微服务、消息中间件、通用插件市场或分布式调度。数据库是运行状态的权威来源；前端缓存、事件订阅和文件日志都不能单独改变运行状态。

可信度依靠良好的代码接口、类型与自动检查、适用的运行证据、明确规则和人工判断共同建立。AI 独立审查是证据的一种，不能替代形式化验证、运行时断言或业务测试。后续覆盖开发、部署、发布和线上反馈，但每个项目按风险选择检查，不要求执行全部测试种类。

## 2. 实现范围

| 范围 | 首版 MVP | 后续 |
| --- | --- | --- |
| 项目上下文 | Project 来源支持本地文件夹或 GitHub/GitLab 远程仓库；每次运行一个 Project | 多仓 Project 关联与协同交付 |
| 工作流 | 内置 feature 开发功能；受支持类型的顺序步骤和人工关卡 | 条件分支、有限循环、只读并行、可视化编辑 |
| 执行 | 本机 Codex/Claude 等本地运行时；单服务实例，全局可以执行多个并行 Run，参考 CodeX 的设计     | 多 Runtime、远程 CI、受控并发 |
| 验证 | 显式验收命令、独立审查、快照有效性 | 集成、性能、安全等检查适配器 |
| 交付 | 摘要、Diff、日志、证据、worktree 位置 | PR/CI 关联、部署、灰度和回滚 |
| 线上 | 不接生产平台 | 观察窗口、指标、异常反馈、新修复任务 |

首版不执行自动提交、推送、合并、部署或外部消息。每次运行最多允许一次实现步骤，不自动重试有副作用的步骤；失败后保留记录，由用户明确发起新的 Run。工作流与 Project 独立，复制产生独立定义，不建立独立 Template 核心对象。暂不支持的模型、配置和步骤必须在运行前拒绝，不能静默忽略。

## 3. 总体结构与依赖

```text
React UI
    │ HTTP 查询/操作；SSE 订阅事件
Local API / Application Service
    ├── Project & Workflow Service
    ├── Run Engine ── Workflow Compiler
    │      ├── Step Handlers ── Codex/Claude Adapter / Command Runner
    │      ├── Repository Service
    │      ├── Approval Service
    │      └── Verification Service
    │             ├── Checks / Tests / Reviews
    │             └── Evidence / Assessment
    └── Storage ── SQLite + Artifact Store
```

执行器依赖模块接口，不依赖 HTTP、React、具体 CLI 参数或文件路径拼接。适配器不直接决定 Run 是否 Pass。存储层提供事务，应用服务负责将状态更新、步骤记录和事件一并提交。SSE 只负责通知与重放，不驱动执行。

建议目录（目标结构，按实际重构逐步落地）：

```text
src/                         前端页面、交互、API 查询缓存
server/
  api/                       本地 HTTP、会话、SSE
  application/               创建运行、审批、取消等用例
  domain/                    数据约定、状态转换、验收规则
  engine/                    编译、调度、步骤处理器
  adapters/                  Codex、命令、Git
  storage/                   SQLite、产物、迁移
shared/                      API DTO、版本化 schema
```

## 4. 模块边界

| 模块 | 负责 | 不负责 |
| --- | --- | --- |
| UI | 配置、确认操作、过程与证据展示 | 调度步骤、直接调用 CLI、判定 Pass |
| Application Service | 校验操作、创建不可变快照、事务协调、幂等处理 | 编写模型提示词、执行 Git 细节 |
| Workflow Compiler | 严格校验定义，输出执行计划及内容哈希 | 执行步骤、修改定义、丢弃未知配置 |
| Run Engine | 状态转换、顺序调度、等待/终止、StepAttempt 生命周期 | 供应商协议、业务验收判断 |
| Step Handlers | 实现明确的步骤类型，返回结构化结果与产物引用 | 绕过权限、直接结束整个 Run |
| Runtime Adapter | 启动 CLI、解析公开事件、模型参数、完成和错误识别 | 调度下一步骤、把模型自述判为 Pass |
| Command Runner | 按 argv 执行确认命令，收集退出码、输出和终止原因 | 自动改写命令、解释业务结果 |
| Project / Repository Service | 解析项目来源、本地检查或远程获取、固定 SHA、创建 worktree、快照、Diff | 修改用户源目录、自动清理仍在使用的 worktree |
| Approval Service | 关卡内容、操作范围、人工决定和有效性 | 把批准当作验收证据充分 |
| Verification Service | 验证计划、检查与测试结果、证据归属和有效性、验收判断 | 自行调度整个 Run、把模型自述视为事实 |
| Storage / Artifact Store | 事务、索引、schema 迁移、文件引用与完整性 | 决定工作流行为 |

这些是代码边界，首版均在同一应用服务内实现，无需独立部署。

## 5. 核心数据模型

所有持久化对象使用稳定 ID；时间使用 UTC，界面按用户时区显示。定义 schema、数据库 schema 和事件 payload 分别版本化。

| 实体 | 关键字段 | 约束 |
| --- | --- | --- |
| Project | id, name, source, createdAt | source 是本地目录或远程仓库的严格联合类型；历史 Run 保存项目来源快照 |
| ProjectSource | kind, localPath? / remoteUrl?, provider?, credentialRef?, defaultRef? | local 与 remote 二选一；远程 provider 支持 github/gitlab/generic，自建实例保留 host；不存明文凭证 |
| Checkout | id, runId, projectId, resolvedCommit, repoRoot, worktreePath, sourceDigest | 一次 Run 的本地执行副本，不是 Project 的身份 |
| Workflow | id, name, currentRevision, sourceWorkflowId?, sourceRevision? | 复制后独立维护；不携带原项目的本地路径或凭证 |
| WorkflowRevision | workflowId, revision, schemaVersion, definition, contentHash | 已发布到 Run 的版本不可变；MVP 可只提供内置定义与复制 |
| Run | id, projectId, mode, status, revision, idempotencyKey, createdAt, endedAt? | mode 为 real/demo；示例不能进入真实统计或执行 |
| RunInputSnapshot | runId, task, workflowSnapshot, workflowHash, criteria, projectSnapshot, resolvedRef, baseCommit, dirtySource, executionConfig | 深拷贝并持久化；原始未提交改动不复制到 worktree |
| Step | id, type, title, role, config, capabilityProfile | id 只是身份；type 决定行为；config 严格按类型校验 |
| StepAttempt | id, runId, stepId, attemptNo, status, inputRefs, outputRefs, startedAt?, endedAt?, error?, terminationReason? | 一次实际执行一个记录；首版不自动重试 |
| AcceptanceCriterion | id, runId, description, required, checkSpec | 首版必需标准均配置明确 argv；无可执行检查需保留 Review |
| Artifact | id, runId, attemptId?, kind, relativePath, digest, size, createdAt | 文件位于受管理目录；引用不暴露任意读取路径 |
| Verification | id, runId, planSnapshot, subject, scope, status | Run 的验证记录；包括检查、测试、审查、证据与判断，不等同一个 AI 步骤 |
| VerificationCheck | id, verificationId, criterionIds, kind, spec, required | 首版 kind 支持命令测试/检查与独立审查；由 StepAttempt 承载实际执行 |
| Evidence | id, verificationId, checkId, criterionId, attemptId, artifactIds, checkResult, snapshotId, collectedAt | 命令证据包含 argv、cwd、退出码、终止原因与日志引用 |
| Assessment | id, verificationId, runId, criterionId?, outcome, evidenceIds, reason, limitations, assessedAt | outcome 为 pass/fail/review；保留历史判断 |
| Approval | id, runId, stepId, operationDigest, planDigest?, snapshotId, status, decisionAt?, actor, comment? | 批准绑定一次操作及上下文，失效后不能复用 |
| Snapshot | id, scope, algorithmVersion, contentDigest, baseCommit, exclusions | 明示覆盖的执行目录内容及排除项 |
| RunEvent | runId, seq, type, payloadVersion, stepAttemptId?, payload, occurredAt | runId + seq 唯一；事件可重放但不重执行 |

关系：Project 表达项目来源；Run 属于一个 Project，冻结工作流 Revision、项目来源和解析后的 commit，并创建 Checkout。Run 包含多个 StepAttempt、Approval、Event 和首版一个 Verification；Verification 包含 VerificationCheck、Evidence 和 Assessment。检查映射验收项，Evidence 引用真实执行和 Artifact，Assessment 汇总判断。Artifact 可独立存在，只有被纳入验证并关联检查及适用范围时才作为 Evidence。

不采用完整事件溯源：SQLite 中的当前状态是权威记录，事件用于审计和前端重放。重要状态变化与事件写入必须在同一事务中。

### 5.1 Project 来源与首版执行边界

Project 首版一个来源：`{kind: local, localPath}` 或 `{kind: remote, remoteUrl, provider, credentialRef?, defaultRef?}`。本地非 Git 文件夹允许登记，但首版依赖 Git worktree 的运行需明确拒绝，不能自动初始化或误用上层仓库；Git 子目录需用户确认实际仓库根目录和执行范围。远程仓库仍在本机获取、检出并执行，remote source 不等于 remote execution。

远程来源支持 GitHub 和 GitLab，包括自建 GitLab 主机；首版使用标准 Git 协议和现有授权凭证，不要求平台 REST API、OAuth 配置或 Webhook。URL 不携带明文口令；凭证引用不进入工作流和运行导出。选定 ref 必须在预检时解析为 commit，确认后获取不到该 commit 时明确失败，不自动改用最新分支。获取失败或私库无权限需展示可行动错误。远程缓存路径可变化，Project ID 不随路径变化。

本地路径与远程 URL 不自动去重合并为同一 Project；后续可显式绑定关系。改来源影响新 Run，旧 Run 始终保留原来源与 commit。工作流在不同 Project 中复用时重新绑定路径、检查命令和凭证。

## 6. 工作流与步骤约定

首版步骤类型：

- `ai.analysis`：只读分析，输出定位与修复方案。
- `human.approval`：展示方案、操作和风险，等待批准或拒绝。
- `ai.implementation`：在指定 worktree 修改代码。
- `command.check`：执行 Run 中用户确认的验收命令。
- `ai.verification`：新上下文只读核对变更、验收条件和证据。

交付摘要由应用服务汇总已有结果生成，不引入具有隐含权限的“交付 Agent”。角色描述职责；Runtime 和 capabilityProfile 决定实际执行边界。首版仅允许已实现的只读/工作区写入能力配置；Skill 名称与 MCP 名称不代表已接入能力。

内置流程：分析 → 方案确认 → 实现 → 命令检查 → 独立验证 → 交付摘要。首版保留显式方案关卡，暂不提供任意连线编辑。编译器检查步骤输入依赖和权限，禁止先验证后检查等无效定义；拒绝无法识别的字段、供应商、类型和 schema 版本。

命令以 argv 数组保存，默认 `shell: false`。这能避免隐式 shell 解析，但用户显式选择解释器仍能执行任意脚本，因此命令、目录和副作用需要确认。Worktree 仅隔离代码目录，不等于网络、凭证或外部服务隔离。

## 7. 运行生命周期与审批

Run 状态：`queued → running → awaiting_approval → running → completed`；也可进入 `failed / cancelled / interrupted`。`cancelling` 表示正在终止进程，确认结束后才标记 cancelled。终态不可恢复执行；重新执行创建新 Run 并记录来源 runId。

StepAttempt 状态：pending、running、waiting、succeeded、failed、cancelled、interrupted。技术执行失败记录 error；测试已执行但不通过的 Run 可以是 completed + Fail，不能把所有验收失败都当成工具异常。

Run 的执行状态与验收结论分离：运行中结论为空；完成后按必需标准汇总 Pass/Fail/Review。取消、中断记录终止原因，不冒充验证结论；可保留部分证据供检查。

创建流程：

1. 验证任务、工作流及 Project 来源；本地来源检查目录与 Git 状态，远程来源通过受管理缓存获取选定 ref，解析预览基准 SHA 和命令。
2. 用户确认；提交操作包含预览 SHA 和命令摘要，若上下文已变化则要求重新确认。
3. 事务保存 Run 输入快照、初始状态及创建事件；相同幂等键和相同请求返回同一个 Run，内容不同返回冲突。
4. 执行器从本地 Git 仓库或远程受管理缓存创建基于确认 SHA 的 worktree，记录 Checkout 和实际执行目录；不重新以可移动分支名决定版本。
5. 每个步骤先保存 Attempt，再启动执行；完成后保存结果、产物引用和下一状态。

审批绑定 operationDigest、方案摘要和代码快照。批准事务核对 Approval 状态与 Run revision，重复提交不重复执行；恢复前重新检查快照，不匹配则终止为需重新检查，不能沿用批准。MVP 只支持批准、拒绝和取消；“要求修改方案”通过新 Run 表达，暂不建设对话式编辑循环。

## 8. Verification：检查、测试、审查与证据

Verification 是形成 high trust 的领域边界，Evidence 是其中的组成部分。其首版流程为：冻结验收标准和检查计划 → 执行命令检查/测试 → 收集结果与 Evidence → 独立审查 → Assessment。执行器负责推进步骤，Verification 负责方法、结果、来源与判断；具体命令仍由 Command Runner 执行，不建设第二套调度器。

长期扩展静态检查、单元/集成/契约/性能/安全测试、运行时验证及线上观察，均归属 Verification 的检查体系；每种检查说明作用范围、执行成本和局限。首版只实现命令检查和独立审查，不为所有测试类型建空模块。`ai.verification` 只是独立审查步骤，不能代表整个 Verification 领域。

Factory 是验证闭环可靠后逐步增加自动触发和受控修复的目标，不是首版新实体或自动放行规则。先记录误判、漏检、人工介入与成本，再按任务类型决定是否扩大自动化；不存在单一分数或某次 Pass 就自动授予长期发布权限。发现问题记录结构化 findings，首版人工发起关联新 Run，后续再增加受限循环及去重触发。

Pass 要求所有必需验收项具有适用且通过的证据，且没有未解决的必需失败或复核项。任一必需检查明确失败为 Fail；缺证、冲突、过期或无法判断为 Review。命令 exit 0 只证明命令执行成功，独立审查仍需说明它与业务标准的关联和限制。

快照复用旧逻辑的基准 SHA、tracked diff、未忽略的 untracked 文件内容，并保存算法版本、范围和排除项。忽略文件、依赖服务及外部配置不自动受代码快照保护；首版显示限制，不声称环境完整可复现。检查前后内容变化使该次证据失效；独立验证期间同样检查。

历史 Assessment 不覆盖；查询当前结果时返回 historicalOutcome、currentOutcome 和 freshness（current/changed/unknown/not_applicable）。产物缺失、摘要不符或 worktree 不可访问时不能继续呈现无条件 Pass。环境敏感证据后续通过有效期及环境版本补充，不能仅靠代码 SHA 判定。

AI 生成的测试与 AI 审查可能共享盲点；界面显示检查方式和未覆盖内容，不将独立上下文包装成正确性保证。

## 9. 存储、事件、进程和 API

SQLite 采用事务和迁移版本管理，首版只允许单服务实例写入。输入快照不可变，运行状态使用 revision 做并发控制。大量日志按文件流式写入，元数据保存相对路径、摘要与大小；先完成文件写入再登记可用产物，异常遗留文件后续清理，不将半成品当作有效证据。

应用数据放在独立用户数据目录，允许显式配置；不依赖源码目录。旧目录只读导入，禁止直接搬走仍关联 Git worktree 的文件。

进程由 runId/attemptId 管理，支持超时、输出上限、取消和进程树终止；取消后仍需回收退出状态，防止迟到结果推进流程。环境变量只传必需配置和获授权凭证引用，不写入模板、日志或 API 响应。只读和写入能力必须由实际工具配置落实，超出可保证的边界明确拒绝。

服务重启：已结束 Run 保留；等待审批 Run 在重新验证上下文后可继续；执行中 Attempt 标记 interrupted，不自动重跑。首版不承诺外部操作 exactly-once。待执行队列在用户重新确认后调度，避免重启悄悄启动任务。

API 使用 `/api/v1`，建议包括：Project 来源管理、工作流读取和复制、运行预检、创建 Run、运行详情、取消、审批决定、受控产物读取。创建 Run 与审批、取消使用幂等键；敏感写操作保留本机同源会话校验。

SSE 事件携带递增 seq，支持断线按游标重放；详情查询返回当前状态与 event cursor，前端去重并在缺口时重新查询。首版开发过渡可保留轮询，但不把轮询实现写进领域层。

## 10. 旧原型复用与重构

已检查旧目录 `work/`；当前项目 `server/` 已有同名执行器副本。以下是旧原型审查结论，不代表当前前端开发进度。本轮原型测试为 40 通过、1 个真实 Codex 测试跳过；测试执行了临时 Git 与验收命令，模型调用主要为模拟，不等于真实端到端通过。

| 原文件/能力 | 处理方案 |
| --- | --- |
| `workflow-compiler.js` 图校验 | 保留规则和用例；重构 type/config schema，拒绝未知字段；图功能延后启用 |
| `canvas-runtime.js` 调度 | 提取顺序调度和关卡；保留分支/循环/并行测试作为后续资产，不进入 MVP 执行路径 |
| `runtime-core.js` 旧固定流程 | 删除独立执行路径，转成统一内置 Workflow；避免两套重试与审批语义 |
| Codex JSON 解析、完成判断 | 提取 Adapter；补流尾处理、取消、错误分类及进程所有权 |
| Git worktree、快照、Diff | 提取 Repository Service；补版本预检、内容范围与生命周期 |
| 命令执行、证据映射、freshness | 提取 Command Runner；证据与结论纳入 Verification，补检查模型、结构化结果与文件完整性 |
| JSON 状态和 JSONL 事件 | 改 SQLite 事务；保留日志文件和只读迁移入口 |
| 浏览器 Workspace / Workflow | 显式导出导入到本地服务；不假定服务端能读取浏览器 localStorage |
| `metrics.js` | 保留统计口径与测试；首版未知人工时间显示未知，不编造指标 |
| `runtime.test.js` 等 | 迁移有用断言，区分 mock、真实命令和真实模型测试 |

已发现需消除的行为差异：无 Workflow 走固定流程，存在隐式两次修复；画布顺序失败直接结束，图模式依赖显式循环。节点 ID 决定权限，role 仅进入提示词；额外 permissions/retry 字段可被静默丢弃。批准包含 Run 级 approvedRisk 标志，无法充分表达一次操作的授权范围。验收命令数组与调用方共享引用，不是真正完整冻结。

迁移顺序：冻结旧 schema 和测试样本 → 定义新领域模型及接口 → 提取 Project/Git/Codex/命令与 Verification → 统一执行器 → 增加事务存储与幂等/取消 → 适配现有 UI → 显式导入旧记录。

Project 迁移不能只把 Workspace 重命名：旧 Workspace 的每个绑定目录映射为独立 local Project，保留 legacyWorkspaceId/legacyFolderId 迁移映射；旧 Run 按目标目录关联 Project，无法确定时保留只读历史并标记待映射。共享工作流保持独立来源关系，不因拆分项目丢失定义。旧 checks、证据引用与结论导入 Verification 的对应检查、Evidence、Assessment，来源或范围未知则不补造有效性。

旧记录导入保留原 ID、原 schema、原结论与日志来源；新字段不能推断时标 unknown。历史只读，活动记录不热迁移、不自动续跑；旧等待审批任务在原系统处理，或在新系统重新预检创建新 Run。浏览器模板导入为带来源的 Workflow，不能误删旧模板或修改旧 Run 快照。导入可重复执行并记录迁移映射，原数据保留备份。

## 11. 分阶段交付与验收

### 阶段 A：简单可用的 MVP（本轮实现目标）

交付 Project 管理（本地目录与远程 GitHub/GitLab 仓库）、内置顺序 Bug 流程、单仓 worktree、一个本机 Codex 适配器、方案审批、命令检查、独立验证、运行历史和证据详情。工作流仅做选择和独立复制，不建设通用编辑器。

完成标准：

1. 本地 Git Project 的真实临时仓库任务从输入走到交付；源仓库未提交改动不被覆盖。远程 Project 验证获取、ref 固定和本地检出，GitHub/GitLab 分别验证来源识别；私有平台访问未实测时单独标注。
2. 未批准前不执行修改；重复批准与重复创建请求不会产生重复执行。
3. 命令真实执行并保存 argv、退出状态和日志，缺证不能 Pass。
4. 检查前后、审批期间及运行结束后代码变化均正确反映为需复核。
5. 取消能停止所管进程；服务中断后不会自动重复有副作用步骤。
6. 示例与真实记录分开；未接入能力在运行前明确拒绝。
7. UI 能查看方案、状态、逐项证据、错误、限制和 worktree；已结束记录不能静默恢复。

真实模型测试作为单独显式执行的验证，需要有效登录和网络；普通自动测试不调用真实模型。单元测试、集成测试、浏览器测试及真实模型测试分别报告，不能相互替代。

### 阶段 B：工作流复用与更灵活的本地执行

按实际需求启用步骤编辑、有限分支/循环、只读并行、明确重试策略和更多 Runtime。沿用旧图规则测试，所有能力进入版本化执行计划；不支持的定义始终拒绝。补充配置兼容、分支失败传播、审批失效及并发隔离测试后再启用。

### 阶段 C：CI 与发布前检查

扩展 Verification 检查类型，增加远程 Job 适配器、外部 ID、状态查询和回调去重，关联代码版本与构建产物。接入集成、契约、性能、安全等按需检查，不重写本地执行器。验收要求远程结果能关联到正确 Run/版本，过期或重复回调不能推进错误运行。

### 阶段 D：部署与发布

实现 Environment、Deployment、Release，以及环境授权、灰度、功能开关和显式回滚操作。部署和放量分开记录，每次操作保存目标、产物、作用范围、审批与外部引用。提供幂等、超时后对账和人工接管；不能因本地任务显示成功就宣称生产已发布。

### 阶段 E：线上观察与反馈

在 Verification 下接入 Observation：按发布版本、环境、流量/用户范围和时间窗口采集监控、异常、日志、追踪等信号。观察策略明确阈值、样本要求和缺数行为。先提供判断与建议，再对获得授权的场景增加自动扩大灰度或回滚。异常反馈创建关联的新任务/Run，不重新打开已经结束的开发 Run。

## 12. 现在需要预留、无需现在实现的兼容性

| 现在保留的约定 | 后续用途 | 首版不做 |
| --- | --- | --- |
| Step type + 严格版本化 config | 增加 remote.job / deploy / observe 类型 | 空实现、虚假的可选项 |
| Project 来源与 Checkout 分离，执行位置首版为 local | 扩展 environmentId、remoteTarget | 环境管理平台 |
| Artifact kind、摘要和来源 | 构建产物身份、部署追踪 | 镜像仓库、签名体系 |
| Verification 的 subject/scope 与检查计划，Evidence 的 snapshot 与时间 | 环境、版本和观察窗口有效性 | 全套监控数据仓库 |
| StepAttempt 的 externalRef 可选扩展 | 关联 CI Job、部署任务 | 远程 Worker、消息队列 |
| Run 的 sourceRunId / correlationId | 线上问题到修复再到发布的关联 | 跨阶段全局编排器 |
| schemaVersion、未知类型拒绝、可迁移存储 | 后续模型升级 | 一次建完所有未来表 |

Environment、Deployment、Release、Observation 是后续明确的领域对象，首版无需创建对应表、页面或伪记录。仅在已知扩展点提供接口和可选关联，避免一个无约束 metadata JSON 承担所有未来语义。

## 13. 当前扩展实现

当前代码在首版闭环上实现了条件分支、有限只读循环、并行只读分析、全局并发队列及多项目批次。多项目批次协调独立 Run，不引入跨仓库事务或整体发布授权。控制流受版本化 schema 与编译校验约束，不能跳过必需输入、审批或验证前置检查。

CI、Environment、Deployment、Release、回滚和 Observation 通过显式命令协议接入，记录外部身份、目标、审批与实际结果。观察问题通过新建关联 Run 继续处理，终态 Run 不恢复。网络部署提供单操作者认证，Docker 提供持久化、健康检查与备份恢复。具体行为与成本见部署及工作流文档。

上文“后续”“首版不做”保留为原始分阶段设计，实际落地状态以交付矩阵和当前 schema 为准。自动生产放量、多租户隔离和通用分布式编排不是当前产品能力。

## 14. 参考与证据边界

- 产品依据：显式工作流、人工授权与可追溯验收的本地研发闭环。
- 界面设计不自动证明 Runtime 或模型能力已接入。
- 长期方向：用户提供的开发/部署/发布/线上验证生命周期图、信任层次图，以及先改善验证闭环、再通过自动触发扩大执行的 factory 图。作为架构方向，不作为必须全部实现的检查清单。
- 原型证据：`runtime-core.js`、`canvas-runtime.js`、`workflow-compiler.js`、`server.js`、`workspaces.js` 和相关测试。当前项目副本见 [server](../server/)。

本文是实施约定，未来行为改变时更新对应章节和 schema 迁移说明；不能将本文里的目标状态当作已完成能力。

逐项核对当前落地状态和验证边界：[2026-11-23 架构复核](AUDIT.zh-CN.md)（[English](AUDIT.md)）。本文原始分阶段目标与当前完成情况分别记录，不能用目标描述代替验收证据。
