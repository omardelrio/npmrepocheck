#!/usr/bin/env node
import { execFile } from "node:child_process";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import { build } from "esbuild";

const execFileAsync = promisify(execFile);
const root = process.cwd();
const seaDir = path.join(root, "dist", "sea");
const binDir = path.join(root, "dist", "bin");
const bundlePath = path.join(seaDir, "pnpmcheker.cjs");
const configPath = path.join(seaDir, "sea-config.json");
const executableName = process.platform === "win32" ? "pnpmcheker.exe" : "pnpmcheker";
const executablePath = path.join(binDir, executableName);
const builder = process.env.BESTPRAC_EXECUTABLE_BUILDER ?? "auto";

await rm(seaDir, { recursive: true, force: true });
await rm(binDir, { recursive: true, force: true });
await mkdir(seaDir, { recursive: true });
await mkdir(binDir, { recursive: true });

await buildCliBundle();

const result = await buildExecutable();
await chmod(executablePath, 0o755);

const { stdout } = await execFileAsync(executablePath, ["--version"], { cwd: root });
process.stdout.write(`Built ${path.relative(root, executablePath)} with ${result} for ${os.platform()}-${os.arch()}\n`);
process.stdout.write(`Version check: ${stdout.trim()}\n`);

async function buildCliBundle() {
  await build({
    entryPoints: [path.join(root, "src", "cli.ts")],
    outfile: bundlePath,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    banner: {
      js: "#!/usr/bin/env node"
    },
    logLevel: "silent"
  });
}

async function buildExecutable() {
  if (builder === "bun") {
    return buildWithBun();
  }
  if (builder === "node-sea") {
    return buildWithNodeSea();
  }
  if (builder !== "auto") {
    throw new Error(`Unsupported BESTPRAC_EXECUTABLE_BUILDER value: ${builder}`);
  }

  if (await canUseNodeSea()) {
    try {
      return await buildWithNodeSea();
    } catch (error) {
      process.stderr.write(`Node SEA build failed, falling back to Bun if available: ${formatError(error)}\n`);
    }
  }

  if (await hasCommand("bun")) {
    return buildWithBun();
  }

  throw new Error(
    "No single-executable builder is available. Install Bun or use a Node.js binary with SEA fuse support."
  );
}

async function buildWithBun() {
  await execFileAsync("bun", ["build", path.join(root, "src", "cli.ts"), "--compile", "--outfile", executablePath], {
    cwd: root
  });

  return "bun";
}

async function buildWithNodeSea() {
  await writeFile(
    configPath,
    JSON.stringify(
      {
        main: bundlePath,
        mainFormat: "commonjs",
        executable: process.execPath,
        output: executablePath,
        disableExperimentalSEAWarning: true,
        useCodeCache: false,
        useSnapshot: false,
        execArgvExtension: "none"
      },
      null,
      2
    ),
    "utf8"
  );

  await execFileAsync(process.execPath, ["--build-sea", configPath], { cwd: root });

  if (process.platform === "darwin") {
    await execFileAsync("codesign", ["--sign", "-", executablePath], { cwd: root });
  }

  return "node-sea";
}

async function canUseNodeSea() {
  const [{ stdout }, binary] = await Promise.all([
    execFileAsync(process.execPath, ["--help"], { cwd: root }),
    import("node:fs/promises").then(({ readFile }) => readFile(process.execPath))
  ]);

  return stdout.includes("--build-sea") && binary.includes("NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2");
}

async function hasCommand(command) {
  try {
    await execFileAsync(command, ["--version"], { cwd: root });
    return true;
  } catch {
    return false;
  }
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}
