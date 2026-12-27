# 提交规范

运行 `npm install` 或 `npm ci` 会在本地 Git 仓库中安装 Husky 钩子。每次 `git commit` 时，`commit-msg` 钩子使用 commitlint 和 `@commitlint/config-conventional` 校验提交信息；不符合规则会阻止提交。

格式：`type(scope): description`，scope 可省略。例如：

```text
feat(workspace): add project search
fix(engine): preserve approval snapshot
chore: configure commitlint hooks
```

支持的 type：`build`、`chore`、`ci`、`docs`、`feat`、`fix`、`perf`、`refactor`、`revert`、`style`、`test`。标题最多 100 字符；使用简明描述，末尾不加句号。破坏性变更采用 Conventional Commits 的 `!` 和 `BREAKING CHANGE:` 约定。

手动校验最近一次提交：

```sh
npm run commitlint -- --last --verbose
```

校验一段提交范围：

```sh
npm run commitlint -- --from HEAD~7 --to HEAD --verbose
```

GitHub PR 的 CI 会校验 base 到 head 范围中的提交。CI、生产依赖安装和不含 `.git` 的 Docker 构建跳过本地钩子安装，避免影响打包；CI 仍直接执行 commitlint 校验。
