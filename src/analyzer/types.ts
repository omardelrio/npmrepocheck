export type CheckStatus = "pass" | "warn" | "fail" | "info";

export type CheckCategory =
  | "identity"
  | "lockfiles"
  | "runtime"
  | "security"
  | "quality"
  | "automation"
  | "maintenance";

export interface PracticeCheck {
  id: string;
  category: CheckCategory;
  status: CheckStatus;
  title: string;
  summary: string;
  recommendation?: string;
  evidence?: string[];
}

export interface ToolSuggestion {
  name: string;
  purpose: string;
  install?: string;
  configHint?: string;
  priority: "high" | "medium" | "low";
  present: boolean;
}

export interface PackageMetadata {
  name: string;
  latest?: string;
  modified?: string;
  deprecated?: string;
  error?: string;
}

export interface BestPracticeReport {
  targetPath: string;
  generatedAt: string;
  packageName?: string;
  packageManager?: string;
  score: {
    value: number;
    pass: number;
    warn: number;
    fail: number;
    info: number;
  };
  checks: PracticeCheck[];
  tools: ToolSuggestion[];
  packages: PackageMetadata[];
}

export interface AnalyzeOptions {
  includeRegistryMetadata?: boolean;
  now?: Date;
}
