# Contributing

Use Node.js 24.20+ and `npm ci`. Keep changes small and describe the resulting behavior and validation evidence.

- Run `npm run format`, `npm run check`, and `npm run test:e2e` before requesting review.
- Use Biome for formatting, imports and linting. Do not introduce ESLint or Prettier.
- Edit file routes in `src/routes/`; Vite regenerates `src/generated-routes.tsx`.
- Add interface strings to `src/i18n/en.json` and `zh-CN.json`; use react-i18next. User data is never silently translated.
- Keep Zod contracts in `shared/`, policy in `server/domain/`, orchestration in `server/engine/`, adapters in `server/adapters/`, and HTTP details in `server/api/`.
- Execution tests use disposable repositories and real local processes. Identify model stubs explicitly. Real-model tests are opt-in.
- Never commit credentials, local databases, source snapshots, personal logs or generated execution artifacts.

Report reproducible bugs using the issue template. Explain design choices when changing evidence freshness, approvals, idempotency or restart behavior.
