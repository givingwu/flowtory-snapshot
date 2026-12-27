# 部署 Flowtory

[English](DEPLOYMENT.md) · [简体中文](DEPLOYMENT.zh-CN.md)

本文部署的是单操作者服务。Flowtory 可以执行命令和连接研发工具，应安装在你控制的机器和系统账号中。

## 一键启动

需要宿主机 Node.js 24+、Docker Engine 或 Docker Desktop，以及 Compose v2.20+。

```sh
git clone https://github.com/givingwu/flowtory-snapshot.git
cd flowtory-snapshot
./scripts/deploy.sh
```

脚本会构建镜像、创建项目挂载目录、启动服务并等待健康检查。它不配置云账号，也不发布你的项目代码。

访问 http://127.0.0.1:4173，使用自动生成的访问令牌登录：

```sh
docker compose exec flowtory cat /data/operator-token
```

没有内置默认密码。令牌首次启动时生成，权限为 `0600`，随数据卷持久保存。浏览器使用 HttpOnly、SameSite 会话 Cookie，12 小时后过期；重启会使旧会话失效。API 写入还需要同源 CSRF 令牌。

## 登录 AI 运行时

镜像安装了固定版本的 Codex 和 Claude CLI，按需登录：

```sh
docker compose exec flowtory codex login --device-auth
docker compose exec flowtory claude auth login
```

按对应 CLI 的提示完成登录。模型权限和费用由服务商账号决定。系统不复制宿主机凭证，容器账号的认证信息保存在 `runtime-home` 卷。不要挂载整个宿主机 home、SSH 目录或 Docker socket。

如果使用环境变量形式的服务商凭证，只在私有 Compose override 或密钥管理系统中提供必要变量。不要把值填进工作流或提交到仓库。普通验收命令不会默认继承 AI 服务商的 API Key。

## 使用本地项目

远程 Git 来源会克隆到受管理的数据卷。本地项目默认映射：

```text
宿主机 ./projects/example-repo  →  容器 /projects/example-repo
```

仓库至少需要一个提交。Git 创建 worktree 时会更新自己的元数据，因此容器 UID 1000 需要有写权限；未提交源文件不会被覆盖。Linux 下建议使用该账号拥有的项目副本，不要为了部署把私有仓库设成所有人可写。

基础镜像提供 Node、npm 和 Git。Python、Go、Java 或项目专用工具需要在扩展 Dockerfile 中安装，不能把宿主机已安装当成容器内已安装。

## 端口与 HTTPS

可以在私有 `.env` 文件中设置：

```dotenv
FLOWTORY_HTTP_PORT=4173
FLOWTORY_PUBLIC_ORIGIN=http://127.0.0.1:4173
FLOWTORY_PROJECTS_DIR=./projects
```

修改对外端口时，同步修改 public origin。通过 SSH 访问时保留默认 `127.0.0.1` 绑定：

```sh
ssh -L 4173:127.0.0.1:4173 user@server
```

公开域名使用已有 HTTPS 反向代理，设置 `FLOWTORY_PUBLIC_ORIGIN=https://flowtory.example.com`。保留原始 Host，关闭 SSE 缓冲。例如在 Nginx HTTPS server 中：

```nginx
location / {
    proxy_pass http://127.0.0.1:4173;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

服务校验配置中的 Host 和 Origin，不信任任意 forwarded host。网络监听必须配置令牌，非本地 public origin 必须使用 HTTPS。不要把明文 HTTP 直接开放到公网。未登录的 `/api/health` 只返回就绪状态和 schema 版本，诊断信息需要登录。

## 持久化与备份

Compose 使用两个命名卷：

| 卷 | 内容 |
| --- | --- |
| `data` | SQLite、产物、Git 镜像、运行 checkout 和访问令牌 |
| `runtime-home` | CLI 账号认证和运行时配置 |

同一个数据卷只能运行一个服务实例。跨进程 SQLite 锁会阻止并发写入，进程异常退出后由操作系统释放。使用能够可靠支持 SQLite 文件锁的本地存储。

离线备份会短暂停止服务，确保数据库和产物处于同一边界：

```sh
./scripts/deploy.sh backup /private/backups/flowtory.tar.gz
docker compose start flowtory
```

目标文件必须不存在。无论成功或失败，备份后服务都保持停止。备份前先完成或取消正在执行的工作。运行时认证在独立卷中，可以通过存储平台的私有卷备份机制保存，也可以恢复后重新登录。

恢复到一个**全新的空数据卷**：

```sh
./scripts/deploy.sh restore /private/backups/flowtory.tar.gz
docker compose up -d --wait
```

恢复操作会拒绝运行中的服务或非空数据卷。只使用该部署生成的可信备份，并保持容器路径 `/data`、`/projects` 不变。本地来源仓库不在数据卷备份中，需要另外保存；仓库或产物缺失时证据会变为未知，不会补造有效性。

需要保留数据时，不要执行 `docker compose down --volumes`。

## 升级与停机

1. 完成或取消活动运行，做私有备份。
2. 拉取经过审阅的版本或提交。
3. 运行 `./scripts/deploy.sh`，等待构建与健康检查。
4. 重新登录并核对运行历史。

中断的副作用不会自动续跑。等待审批的任务会重新核对操作和 checkout 快照。远程操作超时时，通过显式对账查询原有外部 ID，不要重复发起发布。

## 验证部署

```sh
./scripts/deploy.sh status
npm run doctor                             # 只检查原生环境
./scripts/build-image.sh -t flowtory:validation
npm run test:docker                         # 只使用一次性测试卷
```

Docker 测试会登录、创建真实 Git 项目、执行真实检查、验证重启持久化，并备份恢复到新卷，确认不能覆盖已有数据。它不调用模型，不部署业务项目。

真实模型通过 `npm run test:real` 或部署环境中的专用 fixture 单独验收；CI、部署与监控平台必须针对你实际选择的环境和凭证分别验证。

## 可配置部署与版本来源

部署入口需要宿主机 Node.js 24+（只用于读取配置）和 Docker Compose。
先运行 `cp .env.example .env`，按需编辑私有 `.env`，再运行 `./scripts/deploy.sh`。
脚本读取 `.env`，已导出的环境变量优先，不执行文件里的 shell 代码。

- Node 镜像版本来自 `package.json` 的 `engines.node`；Codex/Claude 版本来自
  `config.runtimeVersions`；默认应用镜像标签来自 `version`。升级代码后重新构建即可跟随。
- 可通过 `FLOWTORY_NODE_VERSION`、`FLOWTORY_CODEX_VERSION`、`FLOWTORY_CLAUDE_VERSION`
  和 `FLOWTORY_IMAGE_TAG` 显式覆盖。构建镜像统一使用 `./scripts/build-image.sh`。
- `FLOWTORY_PORT` 为容器监听端口，`FLOWTORY_HTTP_PORT` 为宿主机端口，默认跟随监听端口。
  未配置 `FLOWTORY_PUBLIC_ORIGIN` 时自动使用 `http://127.0.0.1:<宿主机端口>`；HTTPS 域名需显式配置。
- 绑定地址、项目目录、并发数、内存上限和进程上限见 `.env.example`。
  数据和运行时 home 使用 Compose 命名卷；自定义存储位置使用私有 Compose override，保留容器路径。
- 需要直接使用 Compose 时，通过 `node scripts/deployment.mts docker compose config`
  或 `node scripts/deployment.mts docker compose up -d --build` 注入相同配置。

例如 `.env` 只设置 `FLOWTORY_HTTP_PORT=8080`，默认访问地址即为
`http://127.0.0.1:8080`，健康检查继续使用容器监听端口。
