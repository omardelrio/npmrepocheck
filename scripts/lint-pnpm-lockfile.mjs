#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import YAML from "yaml";

const lockfile = YAML.parse(await readFile("pnpm-lock.yaml", "utf8"));
const packages = lockfile?.packages ?? {};
const failures = [];

for (const [name, entry] of Object.entries(packages)) {
  const tarball = entry?.resolution?.tarball;
  const integrity = entry?.resolution?.integrity;

  if (tarball) {
    const url = new URL(tarball);
    if (url.protocol !== "https:") {
      failures.push(`${name} uses non-HTTPS tarball URL: ${tarball}`);
    }
    if (url.hostname !== "registry.npmjs.org") {
      failures.push(`${name} uses unexpected tarball host: ${url.hostname}`);
    }
  }

  if (integrity && !String(integrity).startsWith("sha512-")) {
    failures.push(`${name} uses non-sha512 integrity metadata.`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(`pnpm-lock.yaml passed ${Object.keys(packages).length} package checks.`);
