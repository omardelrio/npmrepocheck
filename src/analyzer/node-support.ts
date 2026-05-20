export interface NodeLine {
  major: number;
  status: "current" | "active-lts" | "maintenance" | "eol";
  eol: string;
}

// Sourced from the Node.js Release Working Group schedule.
// Dates should be refreshed periodically because the upstream schedule may change.
export const NODE_RELEASE_LINES: NodeLine[] = [
  { major: 18, status: "eol", eol: "2025-04-30" },
  { major: 20, status: "eol", eol: "2026-04-30" },
  { major: 22, status: "maintenance", eol: "2027-04-30" },
  { major: 24, status: "active-lts", eol: "2028-04-30" },
  { major: 25, status: "maintenance", eol: "2026-06-01" },
  { major: 26, status: "current", eol: "2029-04-30" }
];

export function findMinimumNodeMajor(range: string): number | undefined {
  const matches = [...range.matchAll(/(?:node\s*)?(?:>=|\^|~|=|>|v)?\s*(\d{1,2})(?:\.\d+)?/gi)]
    .map((match) => Number(match[1]))
    .filter((major) => Number.isInteger(major));

  if (matches.length === 0) {
    return undefined;
  }

  return Math.min(...matches);
}

export function getNodeLine(major: number): NodeLine | undefined {
  return NODE_RELEASE_LINES.find((line) => line.major === major);
}

export function daysUntil(date: string, now: Date): number {
  const end = new Date(`${date}T00:00:00.000Z`).getTime();
  const current = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.ceil((end - current) / 86_400_000);
}
