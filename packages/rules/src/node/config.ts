import { defaultConfig, severitySchema, type AegisConfig, type Rule, type Severity } from "@aegisgraph/core";
import { builtinRules } from "../builtin.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";

const CONFIG_NAMES = ["aegis.config.yaml", "aegis.config.yml", "aegis.config.json"];

export interface LoadedProject {
  config: AegisConfig;
  configPath: string | null;
  rules: Rule[];
}

export function findConfig(start: string): string | null {
  let directory = resolve(start);
  for (let depth = 0; depth < 8; depth++) {
    for (const name of CONFIG_NAMES) {
      const candidate = join(directory, name);
      if (existsSync(candidate)) return candidate;
    }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return null;
}

function asSeverity(value: unknown): Severity | undefined {
  const parsed = severitySchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function parseConfig(text: string, filename: string): AegisConfig {
  const raw = (filename.endsWith(".json") ? JSON.parse(text) : parse(text)) as Record<string, unknown> | null;
  const config = defaultConfig();
  if (!raw || typeof raw !== "object") return config;
  if (raw.failOn === "none" || asSeverity(raw.failOn)) config.failOn = raw.failOn as AegisConfig["failOn"];
  if (typeof raw.customRulesDir === "string") config.customRulesDir = raw.customRulesDir;
  if (raw.rules && typeof raw.rules === "object") {
    for (const [id, value] of Object.entries(raw.rules as Record<string, unknown>)) {
      const entry = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
      config.rules[id] = {
        ...(typeof entry.enabled === "boolean" ? { enabled: entry.enabled } : {}),
        ...(asSeverity(entry.severity) ? { severity: asSeverity(entry.severity) } : {}),
      };
    }
  }
  if (Array.isArray(raw.suppressions)) {
    for (const item of raw.suppressions) {
      if (!item || typeof item !== "object") continue;
      const suppression = item as Record<string, unknown>;
      if (typeof suppression.fingerprint !== "string" || suppression.fingerprint.length === 0) continue;
      config.suppressions.push({
        fingerprint: suppression.fingerprint,
        ...(typeof suppression.until === "string" ? { until: suppression.until } : {}),
        justification: typeof suppression.justification === "string" ? suppression.justification : "unspecified",
      });
    }
  }
  return config;
}

export function loadCustomRules(directory: string): Rule[] {
  if (!existsSync(directory)) return [];
  const rules: Rule[] = [];
  for (const name of readdirSync(directory)) {
    if (!/\.(ya?ml|json)$/.test(name)) continue;
    const file = join(directory, name);
    const raw = (name.endsWith(".json") ? JSON.parse(readFileSync(file, "utf8")) : parse(readFileSync(file, "utf8"))) as Record<string, unknown>;
    if (typeof raw.id !== "string" || typeof raw.cypher !== "string" || typeof raw.name !== "string") {
      throw new Error(`${file} needs id, name, and cypher`);
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(raw.id)) throw new Error(`${file} has an invalid rule id`);
    rules.push({
      id: raw.id,
      name: raw.name,
      severity: asSeverity(raw.severity) ?? "medium",
      summary: typeof raw.summary === "string" ? raw.summary : "",
      remediation: typeof raw.remediation === "string" ? raw.remediation : "",
      cypher: raw.cypher,
    });
  }
  return rules;
}

export function loadProject(start = process.cwd()): LoadedProject {
  const configPath = findConfig(start);
  const config = configPath ? parseConfig(readFileSync(configPath, "utf8"), configPath) : defaultConfig();
  const rules = [...builtinRules];
  if (config.customRulesDir) {
    const base = configPath ? dirname(configPath) : start;
    rules.push(...loadCustomRules(resolve(base, config.customRulesDir)));
  }
  return { config, configPath, rules };
}

export function configTemplate(): string {
  return `version: 1
failOn: high
rules:
  NHIM-001:
    enabled: true
    severity: critical
  NHIM-002:
    enabled: true
  NHIM-003:
    enabled: true
  NHIM-004:
    enabled: true
  NHIM-005:
    enabled: true
suppressions: []
# customRulesDir: ./aegis-rules
`;
}
