# pnpmcheker

Deterministic best-practice checks for pnpm and NPM-based JavaScript/TypeScript projects.

`pnpmcheker` is designed for quick local audits, CI gates, and agent workflows. It does not rely on AI for core findings.

## Quick Start

Run against the current project:

```bash
npx --yes pnpmcheker@latest .
```

Run deterministic local checks only:

```bash
npx --yes pnpmcheker@latest . --no-registry
```

Fail CI on warnings or failures:

```bash
npx --yes pnpmcheker@latest . --no-registry --fail-on warn
```

Emit JSON for automation:

```bash
npx --yes pnpmcheker@latest . --json --fail-on never
```

Write a report to disk:

```bash
npx --yes pnpmcheker@latest . --json --output pnpmcheker-report.json --fail-on never
```

## What It Checks

- `package.json` presence and direct dependency declarations
- lockfile presence, duplicate lockfiles, and package manager alignment
- pinned `packageManager`
- Node engine support and expiration risk
- committed npm auth token risk in `.npmrc`
- test, lint, and typecheck scripts
- GitHub Actions CI
- Dependabot or Renovate dependency update automation
- pnpm adoption, the pinned pnpm version (pnpm 11 or newer recommended), and pnpm security settings
- pnpm lockfile version consistency with the pinned `packageManager`
- developer tooling such as TypeScript, ESLint, Prettier, Vitest/Jest, lockfile-lint, lint-staged, and Husky
- optional npm registry metadata for deprecated or stale direct dependencies

For pnpm projects, it checks `pnpm-workspace.yaml` for supply-chain hardening:

- `minimumReleaseAge`
- `minimumReleaseAgeStrict`
- `trustPolicy: no-downgrade`
- `blockExoticSubdeps`
- dependency build-script approvals

## CLI

```bash
pnpmcheker [options] [path]
```

Arguments:

```text
path  Project path to analyze. Defaults to the current working directory.
```

Options:

```text
-V, --version        Print the version.
--no-registry        Skip npm registry metadata checks.
--json               Print the full report as JSON.
-o, --output <file>  Write the report to a file.
--quiet              Suppress normal stdout. Errors still print to stderr.
--fail-on <level>    Exit non-zero on fail, warn, or never. Default: fail.
-h, --help           Print help.
```

## Exit Codes

- `--fail-on fail`: exits `1` when any failing check is present.
- `--fail-on warn`: exits `1` when any warning or failing check is present.
- `--fail-on never`: exits `0` after a successful scan, even when findings exist.
- CLI/runtime errors exit non-zero.

## Examples

Strict local CI gate:

```bash
npx --yes pnpmcheker@latest . --no-registry --fail-on warn
```

Network-enabled audit:

```bash
npx --yes pnpmcheker@latest .
```

Agent-friendly JSON:

```bash
npx --yes pnpmcheker@latest . --json --fail-on never --quiet
```

Analyze another repo:

```bash
npx --yes pnpmcheker@latest /path/to/project --no-registry
```
