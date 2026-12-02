import { parseAllDocuments } from "yaml";
import { ids } from "@aegisgraph/core";
import { fingerprintSecret, looksLikeSecret } from "../redactor.js";
import {
  codeArtifact,
  emptyFragment,
  lineAtOffset,
  lineOf,
  makeEdge,
  makeNode,
  type Fragment,
} from "../model.js";

interface EnvVar {
  name?: string;
  value?: string;
  valueFrom?: { secretKeyRef?: { name?: string; key?: string } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function addCredential(
  fragment: Fragment,
  file: string,
  line: number,
  name: string,
  options: { hardcoded: boolean; secret?: string; ageDays?: number; injection: string; from: string },
): void {
  const credentialId = ids.credential(name);
  fragment.nodes.push(
    makeNode(credentialId, "Credential", {
      name,
      fingerprint_sha256: options.secret ? fingerprintSecret(options.secret) : "",
      cred_type: "secret",
      is_hardcoded: options.hardcoded,
      age_days: options.ageDays ?? 0,
    }),
  );
  if (options.secret) fragment.secretsRedacted += 1;
  const code = ids.code(file, line);
  fragment.nodes.push(codeArtifact(file, line, "kubernetes"));
  fragment.relationships.push(
    makeEdge("AUTHENTICATES_WITH", options.from, credentialId, { injection_method: options.injection }),
    makeEdge("DEFINED_IN", credentialId, code),
  );
}

export function parseKubernetes(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  let documents;
  try {
    documents = parseAllDocuments(text);
  } catch (error) {
    fragment.diagnostics.push({ level: "error", file, message: error instanceof Error ? error.message : String(error) });
    return fragment;
  }

  for (const document of documents) {
    if (document.errors.length > 0) {
      fragment.diagnostics.push({ level: "warning", file, message: document.errors[0]?.message ?? "invalid yaml" });
      continue;
    }
    const value = document.toJS() as unknown;
    if (!isRecord(value) || typeof value.kind !== "string") continue;
    const line = lineAtOffset(text, document.range?.[0] ?? 0);
    const metadata = isRecord(value.metadata) ? value.metadata : {};
    const name = typeof metadata.name === "string" ? metadata.name : "unnamed";
    const annotations = isRecord(metadata.annotations) ? metadata.annotations : {};
    const ageDays = Number(annotations["aegisgraph.io/age-days"] ?? 0) || 0;
    const code = ids.code(file, line);
    fragment.nodes.push(codeArtifact(file, line, "kubernetes"));

    if (value.kind === "ServiceAccount") {
      const id = ids.identity(name);
      fragment.nodes.push(makeNode(id, "NHIdentity", { name, nhi_type: "service_account", provider: "kubernetes", risk_score: 0 }));
      fragment.relationships.push(makeEdge("DEFINED_IN", id, code));
      continue;
    }

    if (value.kind === "Role" || value.kind === "ClusterRole") {
      const id = ids.policy(name);
      const rules = Array.isArray(value.rules) ? value.rules : [];
      const actions = rules.flatMap((rule) => (isRecord(rule) && Array.isArray(rule.verbs) ? rule.verbs.map(String) : []));
      fragment.nodes.push(
        makeNode(id, "Policy", {
          name,
          actions,
          wildcard_score: actions.includes("*") ? 0.8 : 0.2,
          raw_summary: `${value.kind} ${name} verbs ${actions.join(", ")}`,
        }),
      );
      fragment.relationships.push(makeEdge("DEFINED_IN", id, code));
      continue;
    }

    if (value.kind === "RoleBinding" || value.kind === "ClusterRoleBinding") {
      const roleRef = isRecord(value.roleRef) ? value.roleRef : {};
      const roleName = typeof roleRef.name === "string" ? roleRef.name : "";
      const subjects = Array.isArray(value.subjects) ? value.subjects : [];
      for (const subject of subjects) {
        if (!isRecord(subject) || subject.kind !== "ServiceAccount" || typeof subject.name !== "string") continue;
        const subjectId = ids.identity(subject.name);
        fragment.nodes.push(makeNode(subjectId, "NHIdentity", { name: subject.name, nhi_type: "service_account", provider: "kubernetes", risk_score: 0 }));
        if (roleName) fragment.relationships.push(makeEdge("BOUND_TO", subjectId, ids.policy(roleName)));
      }
      continue;
    }

    if (value.kind === "Secret") {
      const data = { ...(isRecord(value.data) ? value.data : {}), ...(isRecord(value.stringData) ? value.stringData : {}) };
      const holder = ids.identity(`secret-${name}`);
      fragment.nodes.push(makeNode(holder, "NHIdentity", { name: `secret-${name}`, nhi_type: "secret_store", provider: "kubernetes", risk_score: 0 }));
      for (const [key, raw] of Object.entries(data)) {
        const secret = String(raw ?? "");
        const hardcoded = looksLikeSecret(secret);
        addCredential(fragment, file, lineOf(text, key), key, {
          hardcoded,
          secret: hardcoded ? secret : undefined,
          ageDays,
          injection: "secret",
          from: holder,
        });
      }
      continue;
    }

    if (value.kind === "Deployment" || value.kind === "StatefulSet" || value.kind === "DaemonSet") {
      const spec = isRecord(value.spec) ? value.spec : {};
      const template = isRecord(spec.template) ? spec.template : {};
      const pod = isRecord(template.spec) ? template.spec : {};
      const workloadId = ids.identity(`workload-${name}`);
      fragment.nodes.push(makeNode(workloadId, "NHIdentity", { name, nhi_type: "workload", provider: "kubernetes", risk_score: 0 }));
      fragment.relationships.push(makeEdge("DEFINED_IN", workloadId, code));
      const serviceAccount = typeof pod.serviceAccountName === "string" ? pod.serviceAccountName : "";
      if (serviceAccount) {
        const saId = ids.identity(serviceAccount);
        fragment.nodes.push(makeNode(saId, "NHIdentity", { name: serviceAccount, nhi_type: "service_account", provider: "kubernetes", risk_score: 0 }));
        fragment.relationships.push(makeEdge("CAN_ASSUME", workloadId, saId, { cross_account: false }));
      }
      const containers = Array.isArray(pod.containers) ? pod.containers : [];
      for (const container of containers) {
        if (!isRecord(container) || !Array.isArray(container.env)) continue;
        for (const entry of container.env as EnvVar[]) {
          if (!entry?.name) continue;
          if (typeof entry.value === "string" && looksLikeSecret(entry.value)) {
            addCredential(fragment, file, lineOf(text, entry.name), entry.name, {
              hardcoded: true,
              secret: entry.value,
              injection: "env",
              from: workloadId,
            });
          }
          const key = entry.valueFrom?.secretKeyRef?.key;
          if (key) {
            addCredential(fragment, file, lineOf(text, entry.name), key, {
              hardcoded: false,
              injection: "secret_ref",
              from: workloadId,
            });
          }
        }
      }
    }
  }

  return fragment;
}
