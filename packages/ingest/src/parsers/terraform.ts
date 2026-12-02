import { ids } from "@aegisgraph/core";
import {
  asStringList,
  codeArtifact,
  criticalityFor,
  emptyFragment,
  inferClassification,
  inferEnvironment,
  makeEdge,
  makeNode,
  privilegeOf,
  wildcardScore,
  type Fragment,
} from "../model.js";
import { parseHclResources, type HclValue } from "./hcl.js";

const ACCOUNT = "123456789012";

function asString(value: HclValue | undefined): string {
  return typeof value === "string" ? value : "";
}

function asMap(value: HclValue | undefined): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const map: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean") map[key] = String(entry);
  }
  return map;
}

function roleNameFromPrincipal(value: string): string | null {
  const match = value.match(/role\/([A-Za-z0-9+=,.@_-]+)/);
  return match?.[1] ?? null;
}

interface Statement {
  Effect?: string;
  Action?: string | string[];
  Resource?: string | string[];
  Principal?: { AWS?: string | string[] };
}

function statementsOf(policyText: string): Statement[] {
  if (!policyText.trim().startsWith("{")) return [];
  try {
    const parsed = JSON.parse(policyText) as { Statement?: Statement | Statement[] };
    const statement = parsed.Statement;
    if (!statement) return [];
    return Array.isArray(statement) ? statement : [statement];
  } catch {
    return [];
  }
}

function addResource(
  fragment: Fragment,
  arn: string,
  file: string,
  line: number,
  tags?: Record<string, string>,
): string | null {
  if (arn.includes(":role/")) return null;
  let type = "generic";
  let leaf = arn;
  if (arn === "*") {
    type = "wildcard";
    leaf = "*";
  } else if (arn.startsWith("arn:aws:s3")) {
    type = "s3";
    leaf = arn.split(":::")[1]?.replace(/\/\*$/, "") ?? arn;
  } else if (arn.includes(":db:")) {
    type = "rds";
    leaf = arn.split(":db:")[1] ?? arn;
  } else {
    const pieces = arn.split(":");
    leaf = pieces[pieces.length - 1] ?? arn;
    type = pieces[2] ?? "generic";
  }
  const display = tags?.name || `${type}:${leaf}`;
  const environment = inferEnvironment(`${display} ${arn}`, tags?.environment);
  const classification = inferClassification(`${display} ${arn}`, tags?.data);
  const id = ids.resource(display);
  fragment.nodes.push(
    makeNode(id, "Resource", {
      name: display,
      arn_or_uri: arn,
      resource_type: type,
      environment,
      data_classification: classification,
      criticality: criticalityFor(environment, classification),
    }),
    codeArtifact(file, line, "terraform"),
  );
  fragment.relationships.push(makeEdge("DEFINED_IN", id, ids.code(file, line)));
  return id;
}

export function parseTerraform(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  let resources;
  try {
    resources = parseHclResources(text);
  } catch (error) {
    fragment.diagnostics.push({
      level: "error",
      file,
      message: error instanceof Error ? error.message : String(error),
    });
    return fragment;
  }

  for (const resource of resources) {
    const line = resource.line;
    const code = ids.code(file, line);
    fragment.nodes.push(codeArtifact(file, line, "terraform"));
    const tags = asMap(resource.attrs.tags);
    const name = asString(resource.attrs.name) || asString(resource.attrs.identifier) || asString(resource.attrs.bucket) || resource.name;

    if (resource.type === "aws_iam_role" || resource.type === "aws_iam_user") {
      const id = ids.identity(name);
      fragment.nodes.push(
        makeNode(id, "NHIdentity", {
          name,
          nhi_type: resource.type === "aws_iam_user" ? "user" : "role",
          provider: "aws",
          risk_score: 0,
        }),
      );
      fragment.relationships.push(makeEdge("DEFINED_IN", id, code));
      const credentialName = tags.credential;
      if (credentialName) {
        const credentialId = ids.credential(credentialName);
        fragment.nodes.push(
          makeNode(credentialId, "Credential", {
            name: credentialName,
            fingerprint_sha256: "",
            cred_type: "access_key",
            is_hardcoded: false,
            age_days: 0,
          }),
        );
        fragment.relationships.push(makeEdge("GRANTS_IDENTITY", credentialId, id));
      }
      for (const statement of statementsOf(asString(resource.attrs.assume_role_policy))) {
        if (statement.Effect && statement.Effect !== "Allow") continue;
        for (const principal of asStringList(statement.Principal?.AWS)) {
          const principalName = roleNameFromPrincipal(principal);
          if (!principalName) continue;
          const principalId = ids.identity(principalName);
          fragment.nodes.push(
            makeNode(principalId, "NHIdentity", {
              name: principalName,
              nhi_type: "role",
              provider: "aws",
              risk_score: 0,
            }),
          );
          fragment.relationships.push(
            makeEdge("CAN_ASSUME", principalId, id, { cross_account: !principal.includes(ACCOUNT) && principal.startsWith("arn:") }),
          );
        }
      }
      continue;
    }

    if (resource.type === "aws_iam_policy" || resource.type === "aws_iam_role_policy") {
      const policyName = asString(resource.attrs.name) || name;
      const policyId = ids.policy(policyName);
      const description = asString(resource.attrs.description);
      const statements = statementsOf(asString(resource.attrs.policy));
      const actions = [...new Set(statements.flatMap((statement) => (statement.Effect === "Deny" ? [] : asStringList(statement.Action))))];
      const resourceArns = [...new Set(statements.flatMap((statement) => (statement.Effect === "Deny" ? [] : asStringList(statement.Resource))))];
      fragment.nodes.push(
        makeNode(policyId, "Policy", {
          name: policyName,
          actions,
          wildcard_score: wildcardScore(actions, resourceArns),
          raw_summary: [description, policyName, actions.length ? `Actions: ${actions.join(", ")}` : "", resourceArns.length ? `Resources: ${resourceArns.join(", ")}` : ""]
            .filter(Boolean)
            .join(". "),
        }),
      );
      fragment.relationships.push(makeEdge("DEFINED_IN", policyId, code));
      const privilege = privilegeOf(actions.length ? actions : ["read"]);
      for (const arn of resourceArns) {
        const resourceId = addResource(fragment, arn, file, line);
        if (!resourceId) {
          const target = roleNameFromPrincipal(arn);
          if (target && resource.type === "aws_iam_role_policy") {
            const roleId = ids.identity(asString(resource.attrs.role));
            fragment.relationships.push(makeEdge("CAN_ASSUME", roleId, ids.identity(target), { cross_account: false }));
          }
          continue;
        }
        fragment.relationships.push(makeEdge("PERMITS", policyId, resourceId, { privilege_level: privilege }));
      }
      if (resource.type === "aws_iam_role_policy") {
        const roleId = ids.identity(asString(resource.attrs.role));
        fragment.nodes.push(makeNode(roleId, "NHIdentity", { name: asString(resource.attrs.role), nhi_type: "role", provider: "aws", risk_score: 0 }));
        fragment.relationships.push(makeEdge("BOUND_TO", roleId, policyId));
      }
      continue;
    }

    if (resource.type === "aws_iam_role_policy_attachment") {
      const roleName = asString(resource.attrs.role);
      const policyName = asString(resource.attrs.policy_arn).split("/").pop() ?? "";
      if (roleName && policyName) {
        fragment.relationships.push(makeEdge("BOUND_TO", ids.identity(roleName), ids.policy(policyName)));
      }
      continue;
    }

    if (resource.type === "aws_s3_bucket" || resource.type === "aws_db_instance") {
      const leaf = resource.type === "aws_s3_bucket" ? asString(resource.attrs.bucket) || name : asString(resource.attrs.identifier) || name;
      const arn = resource.type === "aws_s3_bucket" ? `arn:aws:s3:::${leaf}` : `arn:aws:rds:us-east-1:${ACCOUNT}:db:${leaf}`;
      addResource(fragment, arn, file, line, tags);
    }
  }

  return fragment;
}
