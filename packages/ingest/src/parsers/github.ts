import { parse } from "yaml";
import { ids } from "@aegisgraph/core";
import { fingerprintSecret, isSecretReference, looksLikeSecret } from "../redactor.js";
import { codeArtifact, emptyFragment, lineOf, makeEdge, makeNode, type Fragment } from "../model.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function consumeEnv(fragment: Fragment, file: string, text: string, env: unknown, identityId: string): void {
  if (!isRecord(env)) return;
  const ages = new Map<string, number>();
  for (const [key, value] of Object.entries(env)) {
    if (key.endsWith("_AGE_DAYS")) ages.set(key.slice(0, -"_AGE_DAYS".length), Number(value) || 0);
  }
  for (const [key, raw] of Object.entries(env)) {
    if (key.endsWith("_AGE_DAYS")) continue;
    const value = String(raw ?? "");
    const reference = isSecretReference(value);
    const hardcoded = looksLikeSecret(value);
    if (!reference && !hardcoded) continue;
    const line = lineOf(text, key);
    const credentialId = ids.credential(key);
    const code = ids.code(file, line);
    fragment.nodes.push(
      makeNode(credentialId, "Credential", {
        name: key,
        fingerprint_sha256: hardcoded ? fingerprintSecret(value) : "",
        cred_type: reference ? "reference" : "api_key",
        is_hardcoded: hardcoded,
        age_days: ages.get(key) ?? 0,
      }),
      codeArtifact(file, line, "github_actions"),
    );
    if (hardcoded) fragment.secretsRedacted += 1;
    fragment.relationships.push(
      makeEdge("AUTHENTICATES_WITH", identityId, credentialId, { injection_method: hardcoded ? "hardcoded" : "secret_ref" }),
      makeEdge("AUTHENTICATES_WITH", code, credentialId, { injection_method: hardcoded ? "hardcoded" : "secret_ref" }),
      makeEdge("DEFINED_IN", credentialId, code),
      makeEdge("GRANTS_IDENTITY", credentialId, identityId),
    );
  }
}

export function parseGitHubActions(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  let workflow: unknown;
  try {
    workflow = parse(text);
  } catch (error) {
    fragment.diagnostics.push({ level: "error", file, message: error instanceof Error ? error.message : String(error) });
    return fragment;
  }
  if (!isRecord(workflow)) return fragment;
  const name = typeof workflow.name === "string" ? workflow.name : file.split("/").pop()?.replace(/\.ya?ml$/, "") ?? "workflow";
  const identityId = ids.identity(`gha-${name}`);
  const code = ids.code(file, 1);
  fragment.nodes.push(
    makeNode(identityId, "NHIdentity", { name: `gha-${name}`, nhi_type: "ci", provider: "github", risk_score: 0 }),
    codeArtifact(file, 1, "github_actions"),
  );
  fragment.relationships.push(makeEdge("DEFINED_IN", identityId, code));
  consumeEnv(fragment, file, text, workflow.env, identityId);
  if (!isRecord(workflow.jobs)) return fragment;
  for (const job of Object.values(workflow.jobs)) {
    if (!isRecord(job)) continue;
    consumeEnv(fragment, file, text, job.env, identityId);
    if (!Array.isArray(job.steps)) continue;
    for (const step of job.steps) {
      if (isRecord(step)) consumeEnv(fragment, file, text, step.env, identityId);
    }
  }
  return fragment;
}
