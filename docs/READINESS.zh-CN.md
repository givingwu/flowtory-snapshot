# 交付与验收入口

本项目的源码职责、逐项验证与明确边界见 [DELIVERY.md](DELIVERY.md)。运行结果以当前提交对应的测试输出为准，不沿用旧提交的测试数量或本机服务状态。

## 使用

- Docker：`./scripts/deploy.sh`，按提示获取访问令牌并登录。
- 原生：`npm ci && npm run build && npm run doctor && npm start`。
- 添加已提交的 Git 项目，创建步骤，预览确认后执行。在运行页审批并检查实际日志、Diff 与证据。
- 多项目：进入“多项目批次”，选择二至八个项目，统一预览并冻结输入，各自独立审批和验收。

## 分层验证

- `npm run check`：Biome、类型检查、构建及确定性测试。
- `npm run test:coverage`：覆盖率门禁。
- `npm run test:e2e`：三浏览器、双语、状态持久化、可访问性和真实命令链路。
- `./scripts/build-image.sh -t flowtory:validation && npm run test:docker`：真实镜像、登录、命令、重启、备份恢复。
- `npm run test:real:default`：单独使用本机真实 Codex 运行默认工作流，不混同于 fixture 验证。

普通 CI 不调用付费模型、不部署业务系统。真实业务项目和外部平台需要针对其环境单独验收。详见[部署说明](DEPLOYMENT.zh-CN.md)。

逐章实现复核、此次补齐项及真实模型证据见[架构复核](AUDIT.zh-CN.md)。本次真实 Claude CLI 配合 `GLM-5.3-FLASH` 完成闭环并通过；默认/sonnet 别名失败也保留记录。复验：`npm run test:real -- --claude --model=GLM-5.3-FLASH`。
