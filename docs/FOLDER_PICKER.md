# Local project directory picker

The project editor uses a shadcn Dialog and the protected POST /api/folders/browse
endpoint. It browses server directories, not uploaded browser files. Confirmation
revalidates the selected folder and returns its canonical realpath. Dismissal does
not change the project. Manual paths and remote Git sources remain available.

FLOWTORY_FOLDER_ROOTS is a JSON array of absolute directory paths. When present,
it replaces the default home and application checkout roots. Empty, malformed,
missing or non-directory configured roots fail closed; no fallback is applied.
Roots, requested directories and children are canonicalized. Traversal, sibling
prefixes and symlinks outside the allowed roots are rejected or omitted.
Only directories are returned, with at most 200 results and 2000 scanned entries.
A truncated listing is explicitly marked. Filesystem access is read-only.

The endpoint inherits the server's loopback Host, Origin, fetch-site, JSON and
session-token checks. Responses are not cached. Browsing checks are not a
filesystem sandbox for later Git execution; repository validation still applies.

## Verification handoff

No commands were executed during implementation, as requested. No acceptance
criterion has a passing result yet. The supplied immutable artifact contains the
approved plan, not execution evidence or the run-9299fe7d diagnosis archive.

Added tests:
- tests/unit/folders.test.ts: canonical paths, aliases, empty directories,
  traversal, sibling prefixes, symlink escape, invalid configuration and limits.
- tests/components/folder-picker.test.tsx: navigation, confirmation, dismissal,
  focus restoration, errors, stale responses and remote project preservation.
- server/tests/system.test.mts: real HTTP browsing, path and session boundaries,
  saving the canonical path and reading it back.
- tests/folder-picker.spec.ts: actual server paths, create/edit/save/refresh,
  cancellation, Chinese/English and light/dark rendering on the configured three
  Playwright browsers.

All directory browsing runtime fixtures use disposable directories and explicit
test roots. The test server removes its fixture on exit. Vitest coverage includes
the new service, project route components and API server.

The next workflow must execute npm run check, npm run verify:coverage and
npm run verify:browser. Inspect archived raw reports and frozen configurations:
the browser suite runs build, three-browser Playwright and CLI regression in
sequence and stops on failure. Missing later reports or skipped tests are not
passing evidence. Review actual new test cases, not only aggregate summaries.
