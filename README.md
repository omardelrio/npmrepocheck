# Bestprac

Bestprac checks NPM-based projects for practical best-practice signals without relying on AI for the critical findings.

The primary analyzer is deterministic. It reads local project files and reports on:

- `package.json` presence and package manager pinning
- lockfile presence, lockfile conflicts, and lockfile/package-manager mismatch
- Node runtime support windows and upcoming expiration risk
- committed npm token risk in `.npmrc`
- pnpm adoption opportunities and pnpm security settings
- test, lint, typecheck, CI, and dependency-update automation
- developer tooling opportunities such as TypeScript, ESLint, Prettier, Vitest/Jest, lockfile-lint, and commit hooks

Optional npm registry metadata checks enrich the report with package deprecation and stale package activity. These use the npm registry directly and do not use AI.

For projects using pnpm, Bestprac also checks for supply-chain hardening in `pnpm-workspace.yaml`:

- `minimumReleaseAge: 1440` or higher
- `minimumReleaseAgeStrict: true`
- `trustPolicy: no-downgrade`
- `blockExoticSubdeps: true` or the modern pnpm default
- build-script approvals from `pnpm approve-builds`

## Run the App

```bash
pnpm install
pnpm build
pnpm start
```

Open `http://localhost:4174` and enter the absolute path to an npm project.

For live development:

```bash
pnpm dev
```

## CLI

```bash
pnpm cli /path/to/project
pnpm cli /path/to/project --no-registry
pnpm cli /path/to/project --json
pnpm cli /path/to/project --json --output /tmp/bestprac-report.json --fail-on never
```

The CLI exits with code `1` when any failing check is present, which makes it usable in CI.

Use `--fail-on warn` to fail on warnings and failures, or `--fail-on never` when an agent should always receive a parseable report.

## Single Executable

Build a native executable for the current platform:

```bash
pnpm build:exe
```

The output is written to `dist/bin/bestprac` on macOS/Linux or `dist/bin/bestprac.exe` on Windows.

The builder creates a bundled CLI first, then produces a single executable. It auto-selects the best local builder:

- Node SEA when the local Node binary supports `--build-sea` and contains the SEA fuse marker
- Bun `build --compile` when Bun is available

Force a builder with:

```bash
BESTPRAC_EXECUTABLE_BUILDER=bun pnpm build:exe
BESTPRAC_EXECUTABLE_BUILDER=node-sea pnpm build:exe
```

## Codex Skill

A local Codex skill was installed at:

```text
/Users/omardelrio/.codex/skills/bestprac-check
```

Agents can invoke it with `$bestprac-check`. Its wrapper script prefers the compiled executable and falls back to the development CLI:

```bash
node /Users/omardelrio/.codex/skills/bestprac-check/scripts/run-bestprac.mjs /path/to/project --no-registry
```

## Notes

Node release-line dates are embedded from the Node.js Release Working Group schedule and should be refreshed as upstream dates change.
