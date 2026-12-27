# 架构逐项复核

[English](AUDIT.md) · [架构约定](ARCHITECTURE.zh-CN.md) · [实现地图](IMPLEMENTATION.md)

本页记录 2026-11-23 对当前 v2 执行路径的复核。源码、协议测试、真实模型与生产验收是不同层次的证据。测试数量及 CI 结果必须对应实际提交；下表不把过去的测试结果当作本次通过。

## 按架构章节核对

| 章节 | 当前实现及本次检查 | 可重复验证 |
| --- | --- | --- |
| 1 目标与决策 | 单服务模块化架构；显式工作流、人工审批、可追溯验收；没有隐式修复执行器 | `compiler.mts`、`engine.mts`；编译和生命周期测试 |
| 2 实现范围 | Project → Step → Run → Evidence；高级控制流沿用统一引擎 | `studio.spec.ts`、`batches.spec.ts`；真实 Git 与命令 |
| 3 结构与依赖 | TypeScript、共享 Zod、Node 24 类型擦除；React Router 文件路由、shadcn、i18next、Biome | `npm run check`；中英文、三浏览器测试 |
| 4 模块边界 | 领域校验、应用服务、存储、Git/进程/AI/MCP Adapter 分开；v1 仅保留回归资产 | [源码职责表](IMPLEMENTATION.md)；v2 HTTP 启动及归档原型测试 |
| 5 数据模型 | 冻结输入、独立 Checkout、带 revision 的状态、不可覆盖的历史判断；审批及操作快照也登记范围/算法/摘要 | Storage、Engine、HTTP 测试；SQLite 真文件 |
| 5.1 项目来源 | 本地目录与远程来源严格联合；GitHub/GitLab 来源标签、预检令牌、SHA 固定和 worktree | `repository-remote.test.ts` 使用真实 HTTPS Git 服务和 git-http-backend；并非私有平台认证验收 |
| 6 工作流 | 严格配置、独立复制、单次实现、前向分支、有限只读循环、只读并行、并发队列及多项目独立 Run | 编译器属性测试、真实重叠执行、取消/跳过/汇合及批次浏览器测试 |
| 7 生命周期与审批 | 操作摘要、revision、checkout 快照绑定；取消等待回收；重启不重放副作用 | `engine.test.mts`；`restart-operation.test.ts` 真正 SIGKILL 后重开 SQLite，已启动操作变 unknown |
| 8 验证 | 真实 argv、JUnit/JSON/LCOV、独立审查、结构化 findings、历史/当前结论、快照与产物完整性 | 信号中断与 exit 1 区分；命令及审查报告篡改、重复/缺失条件 ID、阻塞 finding 回归 |
| 9 存储/进程/API | SQLite 事务、OS 租约、事件 payloadVersion=1、SSE 游标；按 attempt 流式 JSONL 日志；结束后登记摘要 | 真进程 UTF-8 字节限制、取消升级 SIGKILL、完成前可读日志、HTTP/SSE 与租约崩溃测试 |
| 10 旧记录迁移 | 只读复制结束记录，保留原 ID/schema/结论/原文及日志来源；冲突 ID 分开登记，坏记录逐条反馈；活动记录跳过 | `/history` 中英文页及 `/api/v1/history`；临时源文件导入、重复导入、源文件不变、不会创建可执行 Run |
| 11 A–B 交付 | 本地研发闭环和受限控制流已实现；模型验收单独记录，不能由 fixture 替代 | 引擎/浏览器验收；`npm run test:real`；Claude 见下文限制 |
| 11 C–E 扩展 | 显式 CI/部署/发布/观察命令协议、外部 ID、轮询/对账、独立回滚及关联新 Run | 真正的临时适配器子进程；没有连接业务生产平台；没有生产发布 |
| 12 兼容性 | 未知类型/配置拒绝；输入 schema、SQLite schema 和事件 payload 分别处理；旧未版本化事件不补造版本 | 严格 schema、旧记录及事件测试；多租户/分布式 Worker/自动生产放量仍不属于当前契约 |
| 13 当前扩展 | 单操作者网络认证、Docker/Kubernetes 包装、备份恢复及独立批次 | 登录/CSRF/限流系统测试；镜像验收由 CI 执行；K8s 仅离线渲染/schema 校验 |
| 14 证据边界 | 保留失败结果，明确 fixture、真协议和真模型；不把某次 Pass 当作生产授权 | 本页、CI 及当前提交的测试产物 |

## 本次补齐的具体缺口

- 审查原始输出和结构化报告现在参与完整性校验；被改动、删除或历史身份未知时，当前结果降为 Review。历史判断保持不变。
- 审查必须覆盖准确的验收 ID；重复、缺失、未知 ID、相互冲突的 Pass 或未解决的阻塞 finding 不能放行。findings 保存稳定 ID、条件/证据引用、严重性、说明及解决状态，在详情和交付报告中可读。处理问题仍显式创建关联新 Run。
- 普通检查 exit 1 是业务 Fail；信号、超时、取消、输出超限等是技术失败。技术失败取消同组未完成检查，并保留已收集的部分输出。
- AI 运行失败也保留真实原始输出和进程日志。AI Adapter 仅传对应 Runtime 所需的凭据变量，不把它们传给普通命令。
- 大日志按 attempt 流式写入受管理目录，受总字节上限约束。文件关闭后才登记为可用 Artifact；崩溃残留半成品不作为通过证据。
- 进程取消记录原因，并对忽略 SIGTERM 的子进程升级终止。信号退出不再误记成普通非零退出；完成后清理所属进程组及定时器。
- 硬中断恢复将运行中的外部操作标为 unknown，运行/等待 Attempt 标为 interrupted；不会悄悄重放。幂等键冲突也不再从队列移除任务。
- MCP 工具发现遍历所有页面，并拒绝循环游标、重复名称、超限目录和缺失的 HTTP 凭据；新增真实 HTTP 协议测试。
- 历史导入补上读取 API、只读页面、同 ID 不同来源的区分及逐条错误。原日志引用仅作为来源展示，不开放任意旧路径读取，也不推断当前有效性。
- 移除没有执行效果的 `rollbackArgv` 配置。回滚使用独立 `deployment.apply` 步骤，配置 `action: "rollback"`、`deploymentStepId` 和实际 `argv`，独立审批；旧占位字段现在明确拒绝。

## 真实模型与外部环境

本次获授权仅使用私有临时加法示例运行真实 Claude CLI。默认模型和 `sonnet` 两个独立 Run 因当前配置映射到 `glm-5.3[1m]`、529 overloaded 而超时；均没有实际工具调用，失败原始输出和进程日志已保留，摘要复核通过。

随后按操作者提供的确切模型 `GLM-5.3-FLASH` 新建 Run，真实完成分析 → 人工关卡 → 修改 → 命令检查 → 独立审查 → 交付：**completed / Pass，currentOutcome=pass，freshness=current，11 次实际工具调用**。验收命令真实 exit 0；源仓库保持 `a-b`，隔离 worktree 改为 `a+b`。运行的 13 个产物均通过摘要复核；独立审查 findings 为空。这个结果证明所选 CLI/模型在该一次性任务上的闭环，不代表任意项目或所有模型均已验收。

复验命令：`npm run test:real -- --claude --model=GLM-5.3-FLASH`。也可组合 `--default` 验证内置工作流。脚本不修改全局 CLI 配置，不自动重复副作用。

本次本地检查：`npm run check` 113 项通过；覆盖率门禁通过（Lines 67.57%、Branches 58.43%）；三浏览器 48 项通过；e2e CLI 回归 3 项通过；归档原型 41 项通过、2 项显式跳过；K8s 三组离线 schema 校验均通过。普通测试中的 AI 协议 fixture 与上述真实模型任务分开统计。

私有 GitHub/GitLab、特定 CI/监控平台、Linux 容器中的模型认证以及真实业务项目仍需使用目标环境分别验收。此次未部署 Docker 服务、Kubernetes 或业务系统。普通 CI 不调用付费模型。

## 文档维护

当前继续使用仓库内 Markdown，保留稳定章节、相对链接及中英文入口。未来工程化时可按“快速开始、概念、操作、参考、验证证据”组织站点；本轮没有引入文档框架、构建依赖或托管部署。
