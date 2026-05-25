import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeProject } from "./index.js";

let tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

describe("analyzeProject", () => {
  it("fails when package.json is missing", async () => {
    const project = await tempProject();
    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "package-json-required",
        status: "fail"
      })
    );
  });

  it("flags a missing lockfile for npm projects", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "missing-lock",
        packageManager: "npm@10.0.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run", lint: "eslint .", typecheck: "tsc --noEmit" }
      })
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "lockfile-present",
        status: "fail"
      })
    );
  });

  it("passes lockfile checks when the pinned manager matches", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "matching-lock",
        packageManager: "npm@10.0.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run", lint: "eslint .", typecheck: "tsc --noEmit" }
      }),
      "package-lock.json": JSON.stringify({
        name: "matching-lock",
        lockfileVersion: 3,
        packages: {}
      })
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "lockfile-manager-match",
        status: "pass"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "package-lock-modern",
        status: "pass"
      })
    );
  });

  it("fails runtime support when the minimum Node line is EOL", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "old-node",
        packageManager: "npm@10.0.0",
        engines: { node: ">=20" },
        scripts: { test: "vitest run", lint: "eslint ." }
      }),
      "package-lock.json": JSON.stringify({
        name: "old-node",
        lockfileVersion: 3,
        packages: {}
      })
    });

    const report = await analyzeProject(project, {
      includeRegistryMetadata: false,
      now: new Date("2026-05-20T12:00:00.000Z")
    });

    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "node-engine-supported",
        status: "fail"
      })
    );
  });

  it("recommends pnpm when a project uses another package manager", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "npm-project",
        packageManager: "npm@11.9.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run" }
      }),
      "package-lock.json": JSON.stringify({
        name: "npm-project",
        lockfileVersion: 3,
        packages: {}
      })
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.tools).toContainEqual(
      expect.objectContaining({
        name: "pnpm",
        present: false,
        priority: "high"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-security-profile",
        status: "info"
      })
    );
  });

  it("warns pnpm projects that do not configure pnpm security settings", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "pnpm-without-security",
        packageManager: "pnpm@11.1.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run" }
      }),
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n"
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-security-profile",
        status: "pass"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-workspace-security-config",
        status: "warn"
      })
    );
  });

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

  it("warns when packageManager pins pnpm@10 (just below the supported floor)", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "pnpm-ten",
        packageManager: "pnpm@10.9.0",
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

  it("skips lockfile consistency when both the pinned pnpm and the lockfile predate 9", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "pnpm-eight",
        packageManager: "pnpm@8.15.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run" }
      }),
      "pnpm-lock.yaml": "lockfileVersion: '6.0'\n"
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.checks.some((check) => check.id === "pnpm-lockfile-version-consistent")).toBe(false);
  });

  it("passes pnpm security checks when the workspace enables recommended policies", async () => {
    const project = await tempProject({
      "package.json": JSON.stringify({
        name: "pnpm-secure",
        packageManager: "pnpm@11.1.0",
        engines: { node: ">=24" },
        scripts: { test: "vitest run" }
      }),
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
      "pnpm-workspace.yaml": [
        "minimumReleaseAge: 1440",
        "minimumReleaseAgeStrict: true",
        "trustPolicy: no-downgrade",
        "blockExoticSubdeps: true",
        "allowBuilds:",
        "  esbuild: true",
        ""
      ].join("\n")
    });

    const report = await analyzeProject(project, { includeRegistryMetadata: false });

    expect(report.tools).toContainEqual(
      expect.objectContaining({
        name: "pnpm",
        present: true
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-minimum-release-age",
        status: "pass"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-minimum-release-age-strict",
        status: "pass"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-trust-policy",
        status: "pass"
      })
    );
    expect(report.checks).toContainEqual(
      expect.objectContaining({
        id: "pnpm-build-approvals",
        status: "pass"
      })
    );
  });
});

async function tempProject(files: Record<string, string> = {}): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "pnpmcheker-"));
  tempDirs.push(dir);

  await Promise.all(
    Object.entries(files).map(async ([filename, contents]) => {
      await writeFile(path.join(dir, filename), contents);
    })
  );

  return dir;
}
