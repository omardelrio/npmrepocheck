#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command, Option } from "commander";
import { analyzeProject } from "./analyzer/index.js";

const CLI_VERSION = "0.1.0";
type FailOn = "fail" | "warn" | "never";

const program = new Command();

program
  .name("pnpmcheker")
  .version(CLI_VERSION)
  .description("Check pnpm and NPM-based projects for deterministic best-practice signals.")
  .argument("[path]", "project path to analyze", process.cwd())
  .option("--no-registry", "skip npm registry metadata checks")
  .option("--json", "print the full report as JSON")
  .option("-o, --output <file>", "write the report to a file")
  .option("--quiet", "suppress normal stdout; errors still print to stderr")
  .addOption(
    new Option("--fail-on <level>", "exit non-zero on fail, warn, or never")
      .choices(["fail", "warn", "never"])
      .default("fail")
  )
  .action(
    async (
      projectPath: string,
      options: { registry: boolean; json?: boolean; output?: string; quiet?: boolean; failOn: FailOn }
    ) => {
      const report = await analyzeProject(projectPath, {
        includeRegistryMetadata: options.registry
      });

      const rendered = options.json ? `${JSON.stringify(report, null, 2)}\n` : renderTextReport(report);

      if (options.output) {
        const outputPath = path.resolve(options.output);
        await mkdir(path.dirname(outputPath), { recursive: true });
        await writeFile(outputPath, rendered, "utf8");
        if (!options.quiet) {
          console.log(`Wrote pnpmcheker report to ${outputPath}`);
        }
      } else if (!options.quiet) {
        process.stdout.write(rendered);
      }

      process.exitCode = getExitCode(report.score.fail, report.score.warn, options.failOn);
    }
  );

program.parseAsync().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});

function renderTextReport(report: Awaited<ReturnType<typeof analyzeProject>>): string {
  const lines: string[] = [];
  const label = `${report.packageName ?? "unnamed package"} (${report.targetPath})`;
  lines.push(`pnpmcheker report for ${label}`);
  lines.push(
    `Score: ${report.score.value}/100 | pass ${report.score.pass}, warn ${report.score.warn}, fail ${report.score.fail}, info ${report.score.info}`
  );
  lines.push("");

  for (const check of report.checks) {
    const icon = check.status.toUpperCase().padEnd(4);
    lines.push(`${icon} ${check.title}`);
    lines.push(`     ${check.summary}`);
    if (check.recommendation) {
      lines.push(`     Fix: ${check.recommendation}`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

function getExitCode(failures: number, warnings: number, failOn: FailOn): number {
  if (failOn === "never") {
    return 0;
  }
  if (failOn === "warn") {
    return failures > 0 || warnings > 0 ? 1 : 0;
  }
  return failures > 0 ? 1 : 0;
}
