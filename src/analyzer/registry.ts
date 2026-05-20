import type { PackageMetadata } from "./types.js";

interface RegistryDocument {
  "dist-tags"?: {
    latest?: string;
  };
  time?: Record<string, string>;
  versions?: Record<string, { deprecated?: string }>;
}

export async function fetchPackageMetadata(name: string): Promise<PackageMetadata> {
  const url = `https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}`;

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" }
    });

    if (!response.ok) {
      return { name, error: `Registry returned ${response.status}` };
    }

    const document = (await response.json()) as RegistryDocument;
    const latest = document["dist-tags"]?.latest;
    const latestVersion = latest ? document.versions?.[latest] : undefined;

    return {
      name,
      latest,
      modified: document.time?.modified,
      deprecated: latestVersion?.deprecated
    };
  } catch (error) {
    return {
      name,
      error: error instanceof Error ? error.message : "Registry lookup failed"
    };
  }
}
