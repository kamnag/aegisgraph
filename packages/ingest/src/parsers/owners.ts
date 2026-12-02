import { ids } from "@aegisgraph/core";
import { codeArtifact, emptyFragment, makeEdge, makeNode, type Fragment } from "../model.js";

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

export function parseOwners(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = splitCsv(lines[0] ?? "").map((cell) => cell.toLowerCase());
  const emailIndex = header.indexOf("email");
  const teamIndex = header.indexOf("team");
  const statusIndex = header.indexOf("status");
  const ownsIndex = header.indexOf("owns");
  if (emailIndex < 0) {
    fragment.diagnostics.push({ level: "error", file, message: "owners.csv needs an email column" });
    return fragment;
  }
  lines.slice(1).forEach((line, index) => {
    const cells = splitCsv(line);
    const email = (cells[emailIndex] ?? "").toLowerCase();
    if (!email) return;
    const status = (cells[statusIndex] ?? "ACTIVE").toUpperCase() === "OFFBOARDED" ? "OFFBOARDED" : "ACTIVE";
    const team = cells[teamIndex] || "unknown";
    const lineNumber = index + 2;
    const humanId = ids.human(email);
    const code = ids.code(file, lineNumber);
    fragment.nodes.push(
      makeNode(humanId, "HumanOwner", { name: email, email, team, status }),
      codeArtifact(file, lineNumber, "owners"),
    );
    fragment.relationships.push(makeEdge("DEFINED_IN", humanId, code));
    const owns = (cells[ownsIndex] ?? "").split(/[;|]/).map((item) => item.trim()).filter(Boolean);
    for (const identityName of owns) {
      const identityId = ids.identity(identityName);
      fragment.nodes.push(
        makeNode(identityId, "NHIdentity", { name: identityName, nhi_type: "role", provider: "aws", risk_score: 0 }),
      );
      fragment.relationships.push(makeEdge("OWNS", humanId, identityId));
    }
  });
  return fragment;
}
