# Repository instructions

- Preserve unrelated local edits. Never publish, push, merge or execute external deployment commands without task authorization.
- Use TypeScript and shared Zod schemas. Node server code must be erasable by Node 24 type stripping.
- Use shadcn/ui primitives, semantic theme tokens, react-i18next and file routes with React Router.
- Use Biome only for formatting/linting. Run `npm run check` and relevant Playwright tests.
- Never fabricate tool calls, evidence, runtimes or acceptance results. Distinguish deterministic fixtures from real-model runs.
- Keep run inputs immutable; bind approvals to operation digest, revision and checkout snapshot. Do not automatically retry or resume side effects.
- Use private disposable directories for runtime tests. Do not read or overwrite unrelated project state.

- Use `@/` for imports within `src` and `@/shared/` for frontend imports from `shared`; TypeScript, Vite, Vitest, Playwright and shadcn/ui share this alias. Keep imports used directly by Node (including `src/lib/workflow-model.ts`) as native relative paths.

- Commit messages must pass commitlint using Conventional Commits: `type(scope): description` (scope optional), for example `feat(workspace): add project search`.
