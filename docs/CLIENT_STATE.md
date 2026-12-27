# Client state ownership

Zustand owns shared UI intent, not persisted project or execution records.

| Responsibility | Owner |
| --- | --- |
| Sidebar, account menu, dialogs, Inspector, notifications | `src/stores/workspace-ui.ts` |
| Temporary project/workflow selection and editor handoff seeds | `src/stores/workspace-ui.ts` (memory only) |
| Theme and sidebar preference | `src/stores/preferences.ts` (validated, versioned browser storage) |
| Project, workflow, agent, run, approval and evidence data | Existing TanStack Query/service-state adapter and SQLite |
| Route, resource identifiers and the runs project filter (`?project=…`) | React Router |
| Editable form contents and import/export form fields | Component state |
| Locale and language persistence | react-i18next |

Components select only the Zustand fields they need, using `useShallow` for grouped selectors. UI changes are isolated in the shell so they do not replace the server-data Outlet context or reset editor components.

`flowtory.ui.preferences.v1` contains only `{theme, collapsed}` plus a persistence version. Zod validates stored data before hydration. Existing browser preference keys are read without deleting or rewriting their contents. Existing SQLite theme/sidebar fields supply one-time migration defaults; later server refreshes cannot override a client preference. Transient state, run data, credentials and form contents are never persisted in Zustand. Temporary selection IDs are reconciled against current service data, so deleting a project or workflow cannot leave a stale selection.

Tests cover navigation resets, store isolation, selector rendering, persistence allowlisting, malformed data, legacy migration, unavailable storage, form isolation and browser refresh. Run `npm run test:client-state` for the isolated Chromium regression.
