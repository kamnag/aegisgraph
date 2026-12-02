import { EMBEDDING_DIMENSIONS, LABELS } from "./types.js";

const constraint = (label: string) =>
  `CREATE CONSTRAINT ${label.toLowerCase()}_id IF NOT EXISTS FOR (n:${label}) REQUIRE n.id IS UNIQUE`;

/** Cypher run before a snapshot is loaded. Each entry is one statement. */
export function schemaStatements(): string[] {
  const constraints = LABELS.map((label) => constraint(label));
  return [
    ...constraints,
    `CREATE VECTOR INDEX policy_embedding IF NOT EXISTS FOR (p:Policy) ON (p.embedding) OPTIONS { indexConfig: { \`vector.dimensions\`: ${EMBEDDING_DIMENSIONS}, \`vector.similarity_function\`: 'cosine' } }`,
    "CREATE FULLTEXT INDEX identifier_ft IF NOT EXISTS FOR (n:Credential|NHIdentity|AIAgent|Tool|Resource|HumanOwner|MCPServer|Policy) ON EACH [n.name, n.id, n.email]",
  ];
}

export const VECTOR_INDEX = "policy_embedding";
export const FULLTEXT_INDEX = "identifier_ft";
