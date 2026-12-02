import { ids } from "@aegisgraph/core";
import { fingerprintSecret, isSecretReference, looksLikeSecret } from "../redactor.js";
import { codeArtifact, emptyFragment, lineOf, makeEdge, makeNode, type Fragment } from "../model.js";

interface ToolSpec {
  name?: string;
  action_type?: string;
  description?: string;
}

interface ServerSpec {
  command?: string;
  env?: Record<string, string>;
  aegis?: {
    verified?: boolean;
    transport?: string;
    grants_identity?: string;
    tools?: ToolSpec[];
  };
}

export function parseMcp(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  let parsed: { mcpServers?: Record<string, ServerSpec> };
  try {
    parsed = JSON.parse(text) as { mcpServers?: Record<string, ServerSpec> };
  } catch (error) {
    fragment.diagnostics.push({ level: "error", file, message: error instanceof Error ? error.message : String(error) });
    return fragment;
  }
  const servers = parsed.mcpServers ?? {};
  for (const [name, spec] of Object.entries(servers)) {
    const line = lineOf(text, `"${name}"`);
    const serverId = ids.mcp(name);
    const code = ids.code(file, line);
    fragment.nodes.push(
      makeNode(serverId, "MCPServer", {
        name,
        transport: spec.aegis?.transport ?? "stdio",
        verified: spec.aegis?.verified === true,
      }),
      codeArtifact(file, line, "mcp"),
    );
    fragment.relationships.push(makeEdge("DEFINED_IN", serverId, code));
    const grants = spec.aegis?.grants_identity;
    if (grants) {
      const identityId = ids.identity(grants);
      fragment.nodes.push(makeNode(identityId, "NHIdentity", { name: grants, nhi_type: "role", provider: "aws", risk_score: 0 }));
    }
    for (const [key, raw] of Object.entries(spec.env ?? {})) {
      const value = String(raw ?? "");
      const hardcoded = looksLikeSecret(value);
      const reference = isSecretReference(value);
      if (!hardcoded && !reference) continue;
      const credentialId = ids.credential(key);
      const envLine = lineOf(text, `"${key}"`);
      fragment.nodes.push(
        makeNode(credentialId, "Credential", {
          name: key,
          fingerprint_sha256: hardcoded ? fingerprintSecret(value) : "",
          cred_type: reference ? "reference" : "oauth",
          is_hardcoded: hardcoded,
          age_days: 0,
        }),
      );
      if (hardcoded) fragment.secretsRedacted += 1;
      fragment.relationships.push(
        makeEdge("AUTHENTICATES_WITH", serverId, credentialId, { injection_method: hardcoded ? "hardcoded" : "secret_ref" }),
        makeEdge("DEFINED_IN", credentialId, ids.code(file, envLine)),
      );
      fragment.nodes.push(codeArtifact(file, envLine, "mcp"));
      if (grants) fragment.relationships.push(makeEdge("GRANTS_IDENTITY", credentialId, ids.identity(grants)));
    }
    for (const tool of spec.aegis?.tools ?? []) {
      if (!tool.name) continue;
      const toolId = ids.tool(name, tool.name);
      const action = tool.action_type === "WRITE" || tool.action_type === "ADMIN" ? tool.action_type : "READ";
      fragment.nodes.push(
        makeNode(toolId, "Tool", {
          name: tool.name,
          action_type: action,
          description: tool.description ?? tool.name,
        }),
      );
      fragment.relationships.push(makeEdge("EXPOSES", serverId, toolId));
    }
  }
  return fragment;
}
