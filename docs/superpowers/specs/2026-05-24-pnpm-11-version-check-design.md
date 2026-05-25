# pnpm 11 version check — design

**Date:** 2026-05-24
**Status:** Approved (design)
**Component:** `src/analyzer` (the `pnpmcheker` deterministic best-practice analyzer)

## Problem

The analyzer recommends pnpm security settings (`minimumReleaseAge`, `minimumReleaseAgeStrict`, `trustPolicy`, build approvals) that are only available on recent pnpm majors. But it never checks which pnpm version a project is actually on. Worse, `analyzeProject` reads the `packageManager` field and immediately discards the version (`readString(packageJson.packageManager)?.split("@")[0]`), so the version data is thrown away in two places.

We want a static check that confirms a pnpm project is on pnpm 11 or newer, reading from **both** the pinned `packageManager` field and the committed lockfile, and reporting contradictions between them.

## Constraints and reality checks

- **The analyzer is fully static.** It only reads files on disk (`package.json`, `pnpm-lock.yaml`, etc.). No process execution, no `pnpm --version`. The check must work from file contents alone.
- **`lockfileVersion` does not bump per pnpm major.** pnpm 9, 10, and 11 all write `lockfileVersion: '9.0'`. Therefore the lockfile can never _confirm_ "this is pnpm 11." It can only _contradict_ a high pin — e.g. a `packageManager: pnpm@11` paired with a `lockfileVersion` from pnpm 8 or earlier (`< 9.0`), which means the lockfile predates the pinned toolchain.
- **Avoid double-penalizing the score.** The existing `package-manager-pinned` check already warns when the `packageManager` field is missing entirely. The new version check must not pile a second warn on the same root cause.
- Scoring weights (unchanged): `pass = 1.0`, `warn = 0.45`, `fail = 0`.

## Approach

Chosen: **two granular checks** (vs. one consolidated check or extending an existing check). Rationale: it matches the codebase convention of many small, single-purpose checks with distinct IDs; a single status cannot distinguish "old pnpm pinned" (warn) from "lockfile contradicts the pin" (fail); and the two checks map cleanly onto the two requested signals (field floor + lockfile cross-check).

### Placement and gating

- New function `addPnpmVersionChecks(...)` in `src/analyzer/index.ts`, called from `analyzeProject` immediately after `addPnpmSecurityChecks`.
- Gated on the same "is this a pnpm project" condition already used by `addPnpmSecurityChecks`: `packageManager === "pnpm" || lockfiles.some((l) => l.manager === "pnpm")`. Non-pnpm projects get no new checks.

### Shared refactor (targeted, in-scope)

- Add `parsePackageManager(field: unknown): { name?: string; version?: string; major?: number }`. Parses `pnpm@11.1.3+sha512...` → `{ name: "pnpm", version: "11.1.3", major: 11 }`. The `+<hash>` suffix and any prerelease tag are stripped before reading the major.
- Add `parseMajor(version: string | undefined): number | undefined` that returns the leading integer of a dotted version string (`"9.0"` → `9`, `"11.1.3"` → `11`). Reused for both the pnpm version and the lockfile's `lockfileVersion`.
- Replace the two existing `packageManager.split("@")[0]` usages (currently `src/analyzer/index.ts` lines ~63 and ~568) with `parsePackageManager(...).name` so version data is parsed once and not duplicated.
- Add constant `MINIMUM_PNPM_MAJOR = 11`.

### Check A — `pnpm-version-supported` (category: `security`)

Grouped with the other pnpm checks because the rationale for requiring 11 is the security settings it unlocks.

| State                                                            | Status   | Notes                                                                                               |
| ---------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `packageManager` pins pnpm with major ≥ 11                       | **pass** | summary names the version, e.g. "packageManager pins pnpm 11.1.3 (>= 11)."                          |
| pinned pnpm but major < 11 (e.g. `pnpm@9.15.0`)                  | **warn** | recommend `corepack use pnpm@11` and regenerating the lockfile                                      |
| name is pnpm but no parseable version (`packageManager: "pnpm"`) | **warn** | recommend pinning an explicit `pnpm@11`-or-newer version                                            |
| pnpm detected only via lockfile, `packageManager` field absent   | **info** | avoids double-penalizing with `package-manager-pinned`; recommend adding `packageManager: pnpm@11+` |

### Check B — `pnpm-lockfile-version-consistent` (category: `lockfiles`)

Grouped with `lockfile-manager-match` since it is a manifest-vs-lockfile consistency check. Fires only when there is a pnpm `packageManager` pin **and** a `pnpm-lock.yaml` with a parseable `lockfileVersion`.

| State                                                                 | Status    | Notes                                                                          |
| --------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------ |
| lockfile major ≥ 9 (consistent with pnpm 9/10/11)                     | **pass**  | summary states it is _consistent with_ pnpm ≥ 9, not proof of 11               |
| lockfile major < 9 while pinned pnpm major ≥ 9                        | **fail**  | lockfile predates the pinned toolchain; recommend `pnpm install` to regenerate |
| no `pnpm-lock.yaml`, or `lockfileVersion` unparseable, or no pnpm pin | _skipped_ | no row emitted (avoids noise)                                                  |

The fail condition keys off "pinned pnpm major ≥ 9" rather than "≥ 11" because pnpm 9, 10, and 11 all write `lockfileVersion: '9.0'`, so a `< 9` lockfile is necessarily stale relative to any of those pins. When the pinned major is itself < 9 (old pnpm pinned alongside an old lockfile), the two are consistent and Check A already warns about the outdated pnpm.

The `pnpm-lock.yaml` `lockfileVersion` is already captured in `LockfileInfo.version` by `detectLockfiles`; Check B reads it via `parseMajor`.

## Data flow

```
analyzeProject
  ├─ parsePackageManager(packageJson.packageManager) → { name, version, major }
  ├─ detectLockfiles(targetPath) → LockfileInfo[]  (pnpm entry carries lockfileVersion)
  ├─ addPnpmSecurityChecks(...)        (existing, unchanged)
  └─ addPnpmVersionChecks(checks, pmInfo, lockfiles)
        ├─ if not a pnpm project → return (no checks)
        ├─ push Check A based on pmInfo.major
        └─ push Check B based on (pmInfo.major present) + pnpm lockfile major
```

No changes to `BestPracticeReport`, `PracticeCheck`, scoring, the server, or the CLI. The two new checks flow through `buildReport` like every other check.

## Error handling / edge cases

- Malformed `packageManager` (not a string, missing `@`, non-numeric major) → treated as "no parseable version" (Check A warn when pnpm-named, info when absent).
- Malformed or absent `lockfileVersion` → Check B skipped.
- Multiple lockfiles present: Check B reads the `pnpm-lock.yaml` entry specifically; other managers' lockfiles are irrelevant to it.
- A pnpm prerelease pin (e.g. `pnpm@11.0.0-rc.1`) parses major `11` → pass.

## Testing

Vitest, using the existing `tempProject(files)` fixture helper in `src/analyzer/index.test.ts`. New cases:

1. `packageManager: pnpm@11.1.0` + `pnpm-lock.yaml` `lockfileVersion: '9.0'` → `pnpm-version-supported` **pass**, `pnpm-lockfile-version-consistent` **pass**.
2. `packageManager: pnpm@9.15.0` + `'9.0'` → `pnpm-version-supported` **warn**.
3. `packageManager: pnpm@11.1.0` + `lockfileVersion: '6.0'` → `pnpm-lockfile-version-consistent` **fail**.
4. `pnpm-lock.yaml` present, no `packageManager` field → `pnpm-version-supported` **info**.
5. `packageManager: "pnpm"` (no version) + `'9.0'` → `pnpm-version-supported` **warn**.
6. Non-pnpm project (npm) → report contains neither `pnpm-version-supported` nor `pnpm-lockfile-version-consistent`.

## Documentation

- Add `pnpm-version-supported` and `pnpm-lockfile-version-consistent` to the check list in `README.md`.

## Out of scope (YAGNI)

- Reading `engines.pnpm` as a third version source — `packageManager` is the canonical pin; not adding a third signal.
- Making the minimum major (`11`) configurable via CLI/flags — hardcoded constant for now.
- Executing pnpm or any subprocess — the analyzer stays fully static.
- Distinguishing pnpm 9 vs 10 vs 11 from the lockfile — impossible from `lockfileVersion` alone; the design explicitly only detects the `< 9` contradiction.
- Detecting the reverse mismatch (lockfile from a _newer_ pnpm than the pin) — would require a full pnpm-major → lockfile-baseline map; not in scope for this check.
