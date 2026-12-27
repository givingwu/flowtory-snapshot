# Flowtory

> 这是 [Workhub](https://github.com/givingwu/workhub) 复用的 Flowtory 版本，取自提交 `0cddb3c615df25a892c203e69fddc1bec462c082`。仅更新仓库链接和快照说明，保留原始实现。

**把 AI 开发流程变成可配置、可审批、可检查证据的工作台。**

[English](README.md) · [简体中文](README.zh-CN.md)

给 Flowtory 一个 Git 项目和任务，选好步骤，审阅方案并批准执行。它会在独立 checkout 中完成工作，保留代码补丁、命令日志、模型报告和逐项验收结果，让你知道实际做了什么、验证了什么、还缺什么。

```text
项目 + 任务 → 分析 → 人工审批 → 实现 → 检查 → 独立审查
                                              ↓
                                      Diff、日志与验收证据
```

可以在自己的电脑或 Docker 服务器上运行。AI 步骤使用你自己的 Codex 或 Claude Code CLI 账号；只执行命令的工作流不需要模型账号。

## Docker 一键启动

先安装 Docker 和 Compose，然后：

```sh
git clone https://github.com/givingwu/flowtory-snapshot.git
cd flowtory-snapshot
./scripts/deploy.sh
```

打开 **http://127.0.0.1:4173**。获取部署时自动生成的访问令牌，在登录页输入：

```sh
docker compose exec flowtory cat /data/operator-token
```

镜像自带 Git、Node.js、Codex CLI 和 Claude Code CLI。登录你需要使用的运行时：

```sh
docker compose exec flowtory codex login --device-auth
# 或者：
docker compose exec flowtory claude auth login
```

模型使用权限和费用由你的服务商账号决定。认证信息保存在独立的持久化 runtime-home 卷中，不会打进镜像。

**部署到远程服务器时**，默认保持端口仅向服务器本机开放，通过 SSH 连接：

```sh
ssh -L 4173:127.0.0.1:4173 user@your-server
```

随后在自己的浏览器打开相同的本地地址。HTTPS 域名、自定义端口、备份和升级方式见[部署说明](docs/DEPLOYMENT.zh-CN.md)。

## Kubernetes

仓库提供部署清单和手动安装脚本。先在本地渲染文件；这一步不连接或部署到集群：

```sh
./scripts/k8s.sh render > flowtory.yaml
```

准备部署时，先构建镜像并推送到自己的仓库，设置 `FLOWTORY_IMAGE`，再运行 `./scripts/k8s.sh apply`。部署使用单副本、持久化卷、非 root 安全配置和 Recreate 升级策略。存储、TLS、备份和验证方法见 [Kubernetes 说明](deploy/kubernetes/README.md)。

## 第一次执行

1. **添加 Project。** 可以使用 HTTPS／SSH Git 远程地址，也可以选择至少有一个提交的本地 Git 仓库。Docker 下把本地项目放在宿主机 `projects/` 目录中，在界面选择 `/projects/项目名`。
2. **选择 Workflow。** 从内置功能开发或问题修复流程开始。编辑器支持添加、排序和配置步骤；AI 步骤可选择 Bot 和运行时。
3. **填写任务和验收命令。** 命令使用 JSON 参数数组，例如 `["npm", "test"]`。需要安装依赖时，添加显式准备步骤，例如 `["npm", "ci"]`。
4. **预览并确认。** 预览会固定提交、任务、工作流和命令。运行进入人工关卡后，检查方案并作出审批。
5. **检查结果。** 查看 Diff、日志和逐项证据。`Pass`、`Fail`、`Review` 表示验收判断；进程结束或命令返回 0，不等于任务已经正确完成。

执行 checkout 与源目录分开，源仓库中未提交的修改不会被带入运行。一次 Pass 不会自动触发推送、合并或部署。

### 用 ReAct 调度 Bot

在「开始运行 → 工作流」选择「主 Agent · ReAct」，提供目标、仓库和验收条件即可，不需要先设计工作流。也可在工作流编辑器开启 ReAct 并另存新版本。此模式不使用静态步骤，已冻结的旧版本不会被覆盖。

主 Agent 只沿用验证 Bot 的 CLI 和模型，在检出目录之外运行，没有工具、技能或 MCP 绑定。每轮根据启动时冻结的可用 Bot 名单、历史派单、结果和当前证据决定下一项任务，可跳过或再次调用 Bot。例如检查通过就直接独立复核，发现问题才交给修复 Bot，再复查。时间线记录实际派单和理由。

检查限于验证 Bot 的命令白名单，每次检查和修改都需重新审批；可执行技能和外部工具仍受权限限制。只有当前证据和独立复核支持才能通过。遇阻可提前停止，单次运行最多派单 12 次。

## 可以做什么

| 场景 | 支持的能力 |
| --- | --- |
| AI 开发 | Codex／Claude CLI、限定范围的仓库工具、冻结的 Bot 指令和 Skill |
| 多项目协作 | 统一预览并冻结二至八个项目；各自保留独立 checkout、审批和验收 |
| 方法复用 | 工作流版本、独立复制、步骤编辑和不可变运行输入 |
| 验证 | 真实命令、结构化测试报告、独立审查和快照有效性检查 |
| 执行控制 | 人工审批、取消、运行并发上限、条件分支、并行只读分析和有限只读循环 |
| 工具接入 | stdio／HTTP MCP；可执行 Skill 和有副作用的外部工具单独审批 |
| 交付与观察 | 显式 CI、部署、放量、回滚和观察命令，记录外部 ID 与实际结果 |
| 日常运维 | SQLite 持久化、事件重放、重启恢复、Docker 登录认证和离线备份／恢复 |
| 界面 | 中英文、明暗主题、可读报告与运行历史 |

CI 和生产步骤执行的是**你明确配置的命令**。系统不会自动发现你的基础设施，也不会默认获得发布权限。配置示例见[工作流说明](docs/WORKFLOWS.md)，接口见 [API 文档](docs/API.md)。

## 不使用 Docker

需要 **Node.js 26.13.1+**、npm 和 Git。使用 AI 步骤时，另行安装并登录 Codex 或 Claude Code。

```sh
npm ci
npm run build
npm run doctor
npm start
```

打开 http://127.0.0.1:4173/workflows。原生服务默认只监听本机回环地址，数据保存在 `~/.local/share/flowtory`，可以通过 `FLOWTORY_DATA_DIR` 指定其他私有目录。

前端开发时，在 API 服务之外另开终端运行 `npm run dev`。

## 运维与升级

```sh
./scripts/deploy.sh status
./scripts/deploy.sh logs
./scripts/deploy.sh down            # 保留持久化卷
./scripts/deploy.sh backup /private/path/flowtory.tar.gz
```

备份包含源代码、执行证据和访问令牌，需要妥善保存。备份完成后服务保持停止，确认后再启动。需要保留数据时，不要运行 `docker compose down --volumes`。

升级前先备份，再拉取审阅过的版本并重新执行 `./scripts/deploy.sh`。中断的副作用不会被自动恢复或重试。

## 开发与验证

```sh
npm run check           # Biome、类型检查、构建和确定性测试
npm run test:coverage   # 覆盖率门禁
npm run test:e2e        # Chromium、Firefox、WebKit 和可访问性
npm run test:docker     # 镜像、登录、实际执行、重启和恢复
npm run test:real       # 显式运行真实 Codex 任务，使用本机 CLI 账号
```

Docker 测试前需要先执行 `./scripts/build-image.sh -t flowtory:validation`。普通 CI 不调用付费模型，也不接触你的生产平台。确定性 fixture 与真实模型验证分别报告。

开发约定见 [CONTRIBUTING.md](CONTRIBUTING.md)、[安全说明](SECURITY.md)、[架构](docs/ARCHITECTURE.zh-CN.md)和[实现地图](docs/IMPLEMENTATION.md)。

页面元信息、图标、键盘导航、草稿恢复与静态资源缓存见 [Web 基础体验](docs/WEB_FOUNDATIONS.zh-CN.md)。

## 产品边界

Flowtory 是**单操作者研发服务**。命令和工具使用该操作者的系统权限，worktree 不等于安全沙箱。请使用可信工作流和独立运行凭证。当前产品不提供共享多租户托管，也不自动组织跨仓库的生产发布。

采用 MIT 许可证，欢迎贡献。

当前验证层级与未通过项见[架构逐项复核](docs/AUDIT.zh-CN.md)（[English](docs/AUDIT.md)）。“导入历史”可查看旧原型记录，始终只读，不会变成可执行任务。
