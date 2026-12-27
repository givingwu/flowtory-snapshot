# 页面与模块国际化

语言文件位于 `locales/en-US/` 和 `locales/zh-CN/`，按页面或功能模块拆分。`resources.ts` 仅负责组装资源，保持以下 nested keypath：

- `app.shell.*`、`app.messages.*`、`app.connection.*`：工作区外壳、通知和连接提示。
- `pages.workflows.{list,detail,editor}.*`：工作流页面。
- `pages.agents.{list,detail,editor}.*`：智能体页面。
- `pages.runs.{list,detail,create,timeline}.*`：运行页面与时间轴。
- `pages.projects.{list,editor}.*`、`pages.home.overview.*`：项目和概览。
- `modules.{mcp,agentCapabilities,skills,capabilities,runTimeline,stepInspector,profile}.*`：功能模块。
- `common.{dialog,status,labels,api,recovery,notFound,messages}.*`：通用交互与系统状态。

新增或修改文案时，两种语言必须同步更新。测试会检查完整 keypath 对齐、非空翻译和插值参数一致性，不能依赖英文 fallback 掩盖缺失翻译。

页面和组件直接使用 `const { t } = useTranslation()`，字符串属性及文本节点均调用 `t("pages.workflows.list.searchWorkflowsPlaceholder")`，不使用包装组件。动态句子使用具名插值 `t(key, {count, name})`，不要拼接不同语言的句子片段。非 React 的 API 诊断使用 i18next 实例；纯展示辅助函数接收当前 hook 的 `t`，避免通过全局函数掩盖语言依赖。

VS Code 推荐扩展包含 `lokalise.i18n-ally`，打开工作区后可安装推荐扩展。`.vscode/settings.json` 配置了 nested keypath、英文源语言、中文预览，以及 `{locale}/{namespaces}.json` 的路径匹配。目录如 `locales/zh-CN/pages/workflows.json` 会对应 `pages.workflows.*`，编辑器与运行时路径一致，支持跳转、文案预览和缺失翻译检查。

内部状态、操作类型只在展示时通过 `displayValue` 转换，存储值保持稳定。用户填写的任务、工作流与智能体内容、命令参数、文件路径、品牌名、代码、证据和原始运行日志保留原文，不自动翻译或重写。

key 应按含义命名，如 `searchPlaceholder`、`emptyStateTitle`、`saveButton`，文案变化时保持 key 稳定。严格 JSON 无法写注释，因此资源结构与维护约定记录在此文件中。
