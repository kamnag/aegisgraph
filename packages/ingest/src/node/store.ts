import {
  asNumberArray,
  snapshotSchema,
  SNAPSHOT_VERSION,
  type GraphBackend,
  type GraphNode,
  type GraphRelationship,
  type PropertyValue,
  type QueryResult,
  type Snapshot,
} from "@aegisgraph/core";
import { Database, type Connection } from "@relate/relate";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadStatements } from "../statements.js";

export function sanitizeParams(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "bigint") return Number(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeParams(item));
  if (value && typeof value === "object") {
    if ("values" in value && "dtype" in value) {
      const numbers = asNumberArray(value);
      if (numbers) return numbers;
    }
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) output[key] = sanitizeParams(entry);
    }
    return output;
  }
  return value;
}

function normalizeProperty(value: unknown): PropertyValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  const numbers = asNumberArray(value);
  if (numbers) return numbers;
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value;
  return undefined;
}

function normalizeProperties(value: unknown): Record<string, PropertyValue> {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const properties: Record<string, PropertyValue> = {};
  for (const [key, entry] of Object.entries(source)) {
    const normalized = normalizeProperty(entry);
    if (normalized !== undefined) properties[key] = normalized;
  }
  return properties;
}

export class RelateStore {
  private constructor(
    private readonly db: Database,
    private readonly conn: Connection,
    readonly path: string,
    readonly readOnly: boolean,
  ) {}

  static open(path: string, options?: { readOnly?: boolean }): RelateStore {
    const readOnly = options?.readOnly === true;
    const db = Database.open(path, readOnly ? { readOnly: true } : undefined);
    return new RelateStore(db, db.connect(), path, readOnly);
  }

  /** Replace any existing store. The writing process keeps the file locked until it exits. */
  static create(path: string): RelateStore {
    if (existsSync(path)) rmSync(path, { recursive: true, force: true });
    mkdirSync(dirname(path), { recursive: true });
    return RelateStore.open(path);
  }

  backend(): GraphBackend {
    const conn = this.conn;
    return {
      async query(cypher: string, params?: Record<string, unknown>): Promise<QueryResult> {
        const result = conn.query(cypher, (sanitizeParams(params ?? {}) ?? {}) as Record<string, never>);
        const summary = result.consume();
        return {
          columns: [...result.columns],
          rows: result.rows as Array<Record<string, unknown>>,
          elapsedMs: summary.elapsedMs,
        };
      },
    };
  }

  querySync(cypher: string, params?: Record<string, unknown>): QueryResult {
    const result = this.conn.query(cypher, (sanitizeParams(params ?? {}) ?? {}) as Record<string, never>);
    const summary = result.consume();
    return { columns: [...result.columns], rows: result.rows as Array<Record<string, unknown>>, elapsedMs: summary.elapsedMs };
  }

  load(snapshot: Snapshot): void {
    if (this.readOnly) throw new Error(`store ${this.path} is read-only`);
    const statements = loadStatements(snapshot);
    const schema = statements.filter((statement) => statement.params && Object.keys(statement.params).length === 0);
    const data = statements.filter((statement) => Object.keys(statement.params).length > 0);
    for (const statement of schema) {
      try {
        this.conn.query(statement.statement);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/IndexAlreadyExists|EquivalentSchemaRuleAlreadyExists/i.test(message)) throw error;
      }
    }
    this.conn.begin();
    try {
      for (const statement of data) {
        this.conn.query(statement.statement, (sanitizeParams(statement.params) ?? {}) as Record<string, never>);
      }
      this.conn.commit();
    } catch (error) {
      try {
        this.conn.rollback();
      } catch {
        // The failed statement already rolled the transaction back.
      }
      throw error;
    }
    this.db.checkpoint();
  }

  readSnapshot(embedder = "unknown"): Snapshot {
    const nodes = this.querySync("MATCH (n) RETURN n").rows.map((row) => nodeFromValue(row.n));
    const relationships = this.querySync("MATCH (a)-[r]->(b) RETURN a.id AS fromId, b.id AS toId, r").rows.map((row) =>
      relationshipFromValue(row.r, String(row.fromId), String(row.toId)),
    );
    const snapshot = {
      version: SNAPSHOT_VERSION,
      embedder,
      nodes: nodes.sort((left, right) => left.id.localeCompare(right.id)),
      relationships: relationships.sort((left, right) => left.id.localeCompare(right.id)),
    };
    return snapshotSchema.parse(snapshot);
  }
}

function nodeFromValue(value: unknown): GraphNode {
  const node = value as { labels?: string[]; properties?: Record<string, unknown> };
  const properties = normalizeProperties(node.properties);
  const id = String(properties.id ?? "");
  return { id, labels: node.labels?.length ? node.labels : ["Unknown"], properties };
}

function relationshipFromValue(value: unknown, from: string, to: string): GraphRelationship {
  const relationship = value as { type?: string; properties?: Record<string, unknown> };
  const properties = normalizeProperties(relationship.properties);
  const id = String(properties.id ?? `${relationship.type}:${from}->${to}`);
  return { id, type: relationship.type ?? "RELATED", from, to, properties };
}

export function writeSnapshotFile(file: string, snapshot: Snapshot): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
}

export function readSnapshotFile(file: string): Snapshot {
  return snapshotSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}
