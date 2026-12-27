# 本地使用

运行 `npm ci && npm run build`，运行 `npm run doctor` 检查 Node、Git、SQLite、前端构建及本机 CLI，再运行 `npm start`，访问 http://127.0.0.1:4173/workflows。开发时另开终端运行 `npm run dev`。

## 放入项目并执行

1. Projects → New project：选择本地 Git 根目录或远程 Git URL 与 ref；本地仓库至少需要一个提交。
2. Workflows → New workflow / Edit steps：每步选择执行类型和 Agent。`implementation` 前需要显式人工关卡；`testgen` 执行运行中确认的验收命令，开启 Parallel 后并行执行。`command` 是独立准备命令，填写 `{ "argv": ["npm", "ci"] }`，执行前单独审批。
3. `mcp` 步骤填写 `{ "serverId": "tools", "tool": "lookup", "arguments": {} }`；`skill` 填写 `{ "skillId": "my-skill" }`。执行取决于类型和配置，不取决于步骤 ID。
4. 页头插头按钮配置自定义 MCP，先发现实际工具，再在 Agent 中绑定允许的工具名称。可执行 Skill 支持指令、SKILL.md、命令和 MCP；命令必须匹配 Agent allowlist，并单独审批。
5. Start run 填写任务，点击“从任务推荐”或自行添加验收条件；调整验证方式、关联检查及可选项目脚本。检查命令使用 JSON 参数数组，如 `["npm","test"]`。点击 Preview exact run，核对固定提交和检查计划后勾选确认并启动。详见[按任务规划验证](VERIFICATION.zh-CN.md)。
6. 在运行页审批、查看事件、下载报告和 diff、读取命令证据，或停止运行。服务重启不自动重放副作用。

主题和语言在页头切换；配置保存在 SQLite，主题/语言偏好也保留在本浏览器。原先浏览器配置通过显式导入进入 SQLite，原数据保留。

## 外部交付步骤

先在 Environments 中登记目标、允许的操作及凭据变量名称。`ci`、`deploy` 使用显式 `{ "argv": ["你的实际工具", "参数"], "environmentId": "test" }`。`release` 还需 `deploymentStepId` 指向本 Run 中已成功部署的步骤，并填写 `percent`（0–100）和可选 `audience`。观察步骤 `observe` 必须说明 `scope`，支持 `windowSeconds`、`intervalSeconds`、`minimumSamples` 和可选的数值 `threshold`。每个外部步骤有独立审批；不会根据 Pass 自动推送或部署。对接真实服务前需自行配置对应 CLI 和本机认证。

## 检查

`npm run check` 执行 Biome、类型检查、构建及确定性测试；`npm run test:e2e` 使用独立临时数据目录；`npm run test:real` 执行一次性 Git 项目的真实 Codex 工作流。真实模型测试使用本机账号，不在 CI 自动执行。

## 首次运行建议

先用一个已提交的临时 Git 项目和单个 `command` 步骤验证本地环境，再使用 AI 开发流程。命令填写 JSON argv，例如 `["node", "--test"]`；不会自动安装项目依赖。若验收依赖 npm 包，请在确认的命令中显式安排安装，或使用项目自身的可复现检查脚本。

`npm run doctor` 不读取凭证、不调用模型、不修改项目或正式数据。CLI 可执行不代表已登录；真实模型连通性由 `npm run test:real` 单独验证，该脚本只操作自己创建的临时仓库并保留证据位置。

本地非 Git 文件夹可登记，但执行前需要由项目所有者明确初始化并提交；Flowtory 不自动初始化用户目录。运行的 worktree 仅包含已提交版本，未提交源文件不会带入执行副本。

## 回归测试与证据

已执行 `npx e2e init`，并配置不依赖模型账号的真实浏览器回归。`npm run test:all` 包括 Biome、构建、Vitest 单元/属性/组件/进程集成/HTTP 系统测试、V8 覆盖率、Chromium/Firefox/WebKit 回归、Axe 无障碍检查和 e2e CLI 回归。JUnit、HTML、LCOV、trace 与 Markdown 报告保存到忽略目录。

验证检查可选择检查类型、关联一条或多条条件，并登记报告相对路径，例如 `coverage/vitest-junit.xml`。报告必须由本次命令新生成；缺失、全跳过、无法解析或过期报告保留为 Review，JUnit 失败即使命令退出码为 0 也会 Fail。

远程作业的 CLI 适配器应输出 `{ "id": "真实作业 ID", "status": "queued/running/succeeded/failed/cancelled", "url": "可选实际地址" }`。尚未结束时配置 `pollArgv`，参数中的 `{jobId}` 会替换为已启动作业的 ID。CLI 的正常退出不冒充异步作业已通过。超时保存 Unknown，可在运行页仅查询原作业；不重新派发。

显式回滚使用 `deploy` 操作的 `action:"rollback"` 和 `deploymentStepId`，其 argv 必须是你的实际回滚命令，仍需单独审批。观察 CLI 若配置 `threshold:{path,operator,value}`，必须输出可解析的数值 JSON；缺数、超窗或阈值失败都不会被掩盖。

运行结束后可登记人工总分钟数；未知数据不当作零。通过导入形成的工作流保存来源、版本和复制 ID，可再登记接收团队与作者介入情况；身份只标为操作者声明。

`npm run service:start` / `service:status` / `service:stop` 管理持续运行的本地实例，数据位于 `.flowtory/data/`，日志位于 `.flowtory/server.log`。
