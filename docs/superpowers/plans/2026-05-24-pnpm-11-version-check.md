# pnpm 11 version check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two static analyzer checks that confirm a pnpm project is pinned to pnpm 11+ and that its `pnpm-lock.yaml` is not stale relative to the pinned pnpm.

**Architecture:** Both checks live in the existing `analyzeProject` pipeline in `src/analyzer/index.ts`. A new `addPnpmVersionChecks` function (gated to pnpm projects) parses the version out of the `packageManager` field — which the analyzer currently discards — and compares it against `MINIMUM_PNPM_MAJOR = 11` and against the lockfile's `lockfileVersion`. A small `parsePackageManager` / `parseMajor` refactor parses that version once and replaces two duplicated `.split("@")` usages.

**Tech Stack:** TypeScript (ESM, NodeNext), Vitest. Package manager is pnpm. Tests are integration-style against `analyzeProject` using a `tempProject` fixture.

**Spec:** `docs/superpowers/specs/2026-05-24-pnpm-11-version-check-design.md`

---

## File Structure

- **Modify** `src/analyzer/index.ts`
  - Add constant `MINIMUM_PNPM_MAJOR`, interface `PackageManagerInfo`, helpers `parsePackageManager` / `parseMajor`.
  - Replace two `readString(packageJson.packageManager)?.split("@")[0]` usages with the parser.
  - Add `addPnpmVersionChecks(...)` and call it from `analyzeProject`.
- **Modify** `src/analyzer/index.test.ts` — add Check A and Check B test cases (Vitest, `tempProject` fixtures).
- **Modify** `README.md` — document the two new check IDs.

No changes to `types.ts`, `server.ts`, `cli.ts`, or the scoring logic. The two checks flow through `buildReport` like every other `PracticeCheck`.

### Commands

- Full test suite: `pnpm test`
- Single test by name: `pnpm exec vitest run src/analyzer/index.test.ts -t "<test name>"`
- Typecheck: `pnpm typecheck`
- Lint: `pnpm lint`

If `pnpm` is unavailable in your shell, substitute `npx` (e.g. `npx vitest run ...`). Run `pnpm install` first if `node_modules` is missing.

---

## Task 1: Add version-parsing helpers and refactor the discarded-version usages

This is a behavior-preserving refactor. The existing test suite already exercises `packageManager` name usage (`lockfile-manager-match`, pnpm detection), so it must stay green before and after.

**Files:**

- Modify: `src/analyzer/index.ts`

- [ ] **Step 1: Confirm the suite is green before refactoring**

Run: `pnpm test`
Expected: PASS (all existing `analyzeProject` tests pass).

- [ ] **Step 2: Add the constant and the `PackageManagerInfo` interface**

In `src/analyzer/index.ts`, immediately after the `LockfileInfo` interface (the block ending with `}` around line 15), add:

```typescript
interface PackageManagerInfo {
  name?: string;
  version?: string;
  major?: number;
}
```

Then, immediately after the `DEPENDENCY_SECTIONS` constant array (around line 31), add:

```typescript
const MINIMUM_PNPM_MAJOR = 11;
```

- [ ] **Step 3: Add the `parsePackageManager` and `parseMajor` helpers**

In `src/analyzer/index.ts`, immediately after the `readNumber` function (around line 872, before `isDirectory`), add:

```typescript
function parsePackageManager(value: unknown): PackageManagerInfo {
  const field = readString(value);
  if (!field) {
    return {};
  }

  const atIndex = field.indexOf("@");
  if (atIndex === -1) {
    const name = field.trim();
    return name.length > 0 ? { name } : {};
  }

  const name = field.slice(0, atIndex).trim() || undefined;
  // Strip the integrity-hash suffix (e.g. "11.1.3+sha512...") before reading the version.
  const rawVersion = field
    .slice(atIndex + 1)
    .split("+")[0]
    .trim();
  const version = rawVersion.length > 0 ? rawVersion : undefined;

  return { name, version, major: parseMajor(version) };
}

function parseMajor(version: string | undefined): number | undefined {
  if (!version) {
    return undefined;
  }

  const match = /^\s*(\d+)/.exec(version);
  return match ? Number(match[1]) : undefined;
}
```

- [ ] **Step 4: Refactor the `analyzeProject` packageManager read**

In `src/analyzer/index.ts`, find this line in `analyzeProject` (around line 63):

```typescript
const packageManager = readString(packageJson.packageManager)?.split("@")[0];
```

Replace it with:

```typescript
const packageManagerInfo = parsePackageManager(packageJson.packageManager);
const packageManager = packageManagerInfo.name;
```

- [ ] **Step 5: Refactor the `suggestTools` packageManager read**

In `src/analyzer/index.ts`, inside `suggestTools` (around line 568), find:

```typescript
const packageManager = readString(packageJson.packageManager)?.split("@")[0];
```

Replace it with:

```typescript
const packageManager = parsePackageManager(packageJson.packageManager).name;
```

- [ ] **Step 6: Verify the refactor is green and typechecks**

Run: `pnpm typecheck`
Expected: PASS (no type errors).

Run: `pnpm test`
Expected: PASS (same tests as Step 1 — no behavior change).

> Note: `packageManagerInfo` is declared but not yet consumed beyond `.name`. That is expected — Task 2 wires it into the new check. If your linter flags an unused binding, it will be resolved in Task 2; proceed.

- [ ] **Step 7: Commit**

```bash
git add src/analyzer/index.ts
git commit -m "Parse pnpm version from packageManager and dedupe the split"
```

---

## Task 2: Check A — `pnpm-version-supported`

Adds the version-floor check and wires `addPnpmVersionChecks` into the pipeline. Tests assert only the `pnpm-version-supported` ID.

**Files:**

- Modify: `src/analyzer/index.test.ts`
- Modify: `src/analyzer/index.ts`

- [ ] **Step 1: Write the failing tests**

In `src/analyzer/index.test.ts`, add these cases inside the `describe("analyzeProject", ...)` block (after the last existing `it(...)`, before the closing `});` of the describe):

```typescript
it("passes the pnpm version check when packageManager pins pnpm 11 or newer", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-eleven",
      packageManager: "pnpm@11.1.0",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-version-supported",
      status: "pass"
    })
  );
});

it("warns when packageManager pins a pnpm older than 11", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-nine",
      packageManager: "pnpm@9.15.0",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-version-supported",
      status: "warn"
    })
  );
});

it("warns when packageManager names pnpm without a version", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-unversioned",
      packageManager: "pnpm",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-version-supported",
      status: "warn"
    })
  );
});

it("reports info when pnpm is detected only via the lockfile", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-lock-only",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-version-supported",
      status: "info"
    })
  );
});

it("does not add the pnpm version check for non-pnpm projects", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "npm-only",
      packageManager: "npm@10.0.0",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "package-lock.json": JSON.stringify({ name: "npm-only", lockfileVersion: 3, packages: {} })
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks.some((check) => check.id === "pnpm-version-supported")).toBe(false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/analyzer/index.test.ts -t "pnpm version"`
Expected: FAIL — the `pnpm-version-supported` check does not exist yet, so the `toContainEqual` assertions fail (and the "does not add" test passes vacuously).

- [ ] **Step 3: Add the `addPnpmVersionChecks` function (Check A only)**

In `src/analyzer/index.ts`, immediately after the `addPnpmSecurityChecks` function (the block ending with `}` around line 488), add:

```typescript
function addPnpmVersionChecks(
  checks: PracticeCheck[],
  packageManager: PackageManagerInfo,
  lockfiles: LockfileInfo[]
): void {
  const pnpmLock = lockfiles.find((lockfile) => lockfile.manager === "pnpm");
  const usingPnpm = packageManager.name === "pnpm" || pnpmLock !== undefined;
  if (!usingPnpm) {
    return;
  }

  const pinnedPnpm = packageManager.name === "pnpm";
  const major = pinnedPnpm ? packageManager.major : undefined;

  if (major !== undefined && major >= MINIMUM_PNPM_MAJOR) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "pass",
      title: "pnpm is pinned to a supported major",
      summary: `packageManager pins pnpm ${packageManager.version} (>= ${MINIMUM_PNPM_MAJOR}).`
    });
  } else if (major !== undefined) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "warn",
      title: "pnpm is pinned below the recommended major",
      summary: `packageManager pins pnpm ${packageManager.version}, which is older than ${MINIMUM_PNPM_MAJOR}.`,
      recommendation: `Upgrade with corepack use pnpm@${MINIMUM_PNPM_MAJOR} and regenerate pnpm-lock.yaml so the release-age, trust-policy, and build-approval settings this tool checks are available.`
    });
  } else if (pinnedPnpm) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "warn",
      title: "pnpm version is not pinned",
      summary: "packageManager names pnpm but does not pin a version.",
      recommendation: `Pin an explicit version such as packageManager: pnpm@${MINIMUM_PNPM_MAJOR} so the toolchain is reproducible.`
    });
  } else {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "info",
      title: "pnpm version is not declared",
      summary: "A pnpm lockfile is present but packageManager does not pin pnpm.",
      recommendation: `Add packageManager: pnpm@${MINIMUM_PNPM_MAJOR} so the pnpm version is pinned and reproducible.`
    });
  }
}
```

- [ ] **Step 4: Wire the call into `analyzeProject`**

In `src/analyzer/index.ts`, find this line in `analyzeProject` (around line 67):

```typescript
await addPnpmSecurityChecks(checks, targetPath, lockfiles, packageManager);
```

Add the new call on the line directly after it:

```typescript
await addPnpmSecurityChecks(checks, targetPath, lockfiles, packageManager);
addPnpmVersionChecks(checks, packageManagerInfo, lockfiles);
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm exec vitest run src/analyzer/index.test.ts -t "pnpm version"`
Expected: PASS (all five Check A cases pass).

Run: `pnpm test`
Expected: PASS (full suite green — existing pnpm tests are unaffected because they assert presence of specific IDs).

- [ ] **Step 6: Commit**

```bash
git add src/analyzer/index.ts src/analyzer/index.test.ts
git commit -m "Add pnpm-version-supported check for pnpm 11 floor"
```

---

## Task 3: Check B — `pnpm-lockfile-version-consistent`

Extends `addPnpmVersionChecks` with the lockfile cross-check. Tests assert only the `pnpm-lockfile-version-consistent` ID.

**Files:**

- Modify: `src/analyzer/index.test.ts`
- Modify: `src/analyzer/index.ts`

- [ ] **Step 1: Write the failing tests**

In `src/analyzer/index.test.ts`, add these cases inside the `describe("analyzeProject", ...)` block (after the Task 2 cases, before the closing `});`):

```typescript
it("passes lockfile consistency when the pnpm lockfile version matches the pinned major", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-consistent",
      packageManager: "pnpm@11.1.0",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-lockfile-version-consistent",
      status: "pass"
    })
  );
});

it("fails lockfile consistency when the pnpm lockfile predates the pinned pnpm", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-stale-lock",
      packageManager: "pnpm@11.1.0",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '6.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks).toContainEqual(
    expect.objectContaining({
      id: "pnpm-lockfile-version-consistent",
      status: "fail"
    })
  );
});

it("skips lockfile consistency when pnpm is detected only via the lockfile", async () => {
  const project = await tempProject({
    "package.json": JSON.stringify({
      name: "pnpm-lock-only-consistency",
      engines: { node: ">=24" },
      scripts: { test: "vitest run" }
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
  });

  const report = await analyzeProject(project, { includeRegistryMetadata: false });

  expect(report.checks.some((check) => check.id === "pnpm-lockfile-version-consistent")).toBe(false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/analyzer/index.test.ts -t "lockfile consistency"`
Expected: FAIL — the `pnpm-lockfile-version-consistent` check does not exist yet, so the `pass` and `fail` assertions fail (the "skips" test passes vacuously).

- [ ] **Step 3: Add the Check B block to `addPnpmVersionChecks`**

In `src/analyzer/index.ts`, append the following block inside `addPnpmVersionChecks`, after the Check A `if / else` chain and before the function's closing `}`. The complete function should now read exactly:

```typescript
function addPnpmVersionChecks(
  checks: PracticeCheck[],
  packageManager: PackageManagerInfo,
  lockfiles: LockfileInfo[]
): void {
  const pnpmLock = lockfiles.find((lockfile) => lockfile.manager === "pnpm");
  const usingPnpm = packageManager.name === "pnpm" || pnpmLock !== undefined;
  if (!usingPnpm) {
    return;
  }

  const pinnedPnpm = packageManager.name === "pnpm";
  const major = pinnedPnpm ? packageManager.major : undefined;

  if (major !== undefined && major >= MINIMUM_PNPM_MAJOR) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "pass",
      title: "pnpm is pinned to a supported major",
      summary: `packageManager pins pnpm ${packageManager.version} (>= ${MINIMUM_PNPM_MAJOR}).`
    });
  } else if (major !== undefined) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "warn",
      title: "pnpm is pinned below the recommended major",
      summary: `packageManager pins pnpm ${packageManager.version}, which is older than ${MINIMUM_PNPM_MAJOR}.`,
      recommendation: `Upgrade with corepack use pnpm@${MINIMUM_PNPM_MAJOR} and regenerate pnpm-lock.yaml so the release-age, trust-policy, and build-approval settings this tool checks are available.`
    });
  } else if (pinnedPnpm) {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "warn",
      title: "pnpm version is not pinned",
      summary: "packageManager names pnpm but does not pin a version.",
      recommendation: `Pin an explicit version such as packageManager: pnpm@${MINIMUM_PNPM_MAJOR} so the toolchain is reproducible.`
    });
  } else {
    checks.push({
      id: "pnpm-version-supported",
      category: "security",
      status: "info",
      title: "pnpm version is not declared",
      summary: "A pnpm lockfile is present but packageManager does not pin pnpm.",
      recommendation: `Add packageManager: pnpm@${MINIMUM_PNPM_MAJOR} so the pnpm version is pinned and reproducible.`
    });
  }

  const lockMajor = parseMajor(pnpmLock?.version);
  if (major === undefined || lockMajor === undefined) {
    return;
  }

  if (lockMajor >= 9) {
    checks.push({
      id: "pnpm-lockfile-version-consistent",
      category: "lockfiles",
      status: "pass",
      title: "pnpm lockfile version is consistent with the pinned major",
      summary: `pnpm-lock.yaml lockfileVersion ${pnpmLock?.version} is consistent with pnpm >= 9.`
    });
  } else if (major >= 9) {
    checks.push({
      id: "pnpm-lockfile-version-consistent",
      category: "lockfiles",
      status: "fail",
      title: "pnpm lockfile predates the pinned pnpm version",
      summary: `packageManager pins pnpm ${packageManager.version}, but pnpm-lock.yaml uses lockfileVersion ${pnpmLock?.version}, which is generated by pnpm older than 9.`,
      recommendation: "Regenerate the lockfile with the pinned pnpm by running pnpm install.",
      evidence: ["pnpm-lock.yaml"]
    });
  }
}
```

> Why `major >= 9` (not `>= 11`) for the fail branch: pnpm 9, 10, and 11 all write `lockfileVersion '9.0'`, so a `< 9` lockfile is stale relative to any of those pins. When the pinned major is itself `< 9`, the old-pnpm/old-lockfile pair is consistent and Check A already warns about the outdated pnpm, so no row is emitted (the lockfile-only-detection case `major === undefined` also emits no row).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec vitest run src/analyzer/index.test.ts -t "lockfile consistency"`
Expected: PASS (all three Check B cases pass).

Run: `pnpm test`
Expected: PASS (full suite green).

- [ ] **Step 5: Commit**

```bash
git add src/analyzer/index.ts src/analyzer/index.test.ts
git commit -m "Add pnpm-lockfile-version-consistent cross-check"
```

---

## Task 4: Document the new checks in the README

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update the "What It Checks" list**

In `README.md`, find this line (line 49):

```markdown
- pnpm adoption and pnpm security settings
```

Replace it with these two lines:

```markdown
- pnpm adoption, the pinned pnpm version (pnpm 11 or newer recommended), and pnpm security settings
- pnpm lockfile version consistency with the pinned `packageManager`
```

- [ ] **Step 2: Verify the README mentions both behaviors**

Run: `grep -n "pnpm 11 or newer" README.md && grep -n "lockfile version consistency" README.md`
Expected: both `grep` commands print a matching line (non-zero output, exit 0).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "Document pnpm version and lockfile consistency checks"
```

---

## Task 5: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Typecheck**

Run: `pnpm typecheck`
Expected: PASS (no type errors).

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: PASS (no lint errors). Note `packageManagerInfo` is now consumed by `addPnpmVersionChecks`, so no unused-binding warning.

- [ ] **Step 3: Full test suite**

Run: `pnpm test`
Expected: PASS — all pre-existing tests plus the 8 new cases (5 for Check A, 3 for Check B).

- [ ] **Step 4: Confirm the new checks appear when run against this repo**

This repo pins `packageManager: pnpm@11.1.3` with `pnpm-lock.yaml` `lockfileVersion 9.0`, so both checks should report.

Run: `pnpm cli . --no-registry --json --fail-on never | grep -E "pnpm-version-supported|pnpm-lockfile-version-consistent"`
Expected: both IDs appear; `pnpm-version-supported` is `pass` and `pnpm-lockfile-version-consistent` is `pass`.

---

## Self-Review notes (author)

- **Spec coverage:** Check A (4 states) → Task 2; Check B (3 states) → Task 3; shared `parsePackageManager`/`parseMajor` + dedupe + `MINIMUM_PNPM_MAJOR` → Task 1; testing (6 spec cases, expanded to 8 `it` blocks) → Tasks 2–3; README → Task 4; "fully static / no subprocess" honored (file reads only). Out-of-scope items (engines.pnpm, configurable major, reverse mismatch, distinguishing 9/10/11) are intentionally not implemented.
- **Type consistency:** `PackageManagerInfo { name?, version?, major? }`, `parsePackageManager(value: unknown)`, `parseMajor(version: string | undefined)`, and `addPnpmVersionChecks(checks, packageManager, lockfiles)` are used identically everywhere they appear. `LockfileInfo.version` is the existing `string | undefined` field fed to `parseMajor`.
- **No placeholders:** every code and command step contains the literal content to use.
