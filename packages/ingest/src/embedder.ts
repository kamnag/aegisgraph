import { EMBEDDING_DIMENSIONS, sha256Hex } from "@aegisgraph/core";

export interface Embedder {
  id: string;
  dimensions: number;
  embed(text: string): Promise<number[]>;
}

export type EmbedderKind = "local" | "hash" | "minilm";

/**
 * Tokens that should land near each other. Dimensions 0-3 are the
 * "allow all actions / administrator" basis used by the Shadow Admin story.
 */
const LEXICON: Record<string, number[]> = {
  administratoraccess: [0, 1],
  administrator: [0, 1],
  admin: [0],
  all: [1, 2],
  action: [2],
  actions: [2],
  allow: [3],
  allows: [3],
  iam: [4],
  billing: [5],
  s3: [6],
  bucket: [6],
  buckets: [6],
  resource: [7],
  resources: [7],
  read: [20],
  readonly: [20],
  write: [21],
  public: [30],
  documentation: [30],
  docs: [30],
};

const ADMIN_PHRASE = /administrator\s*access|administratoraccess|allow all actions|all actions on all resources/i;

function l2normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  return vector.map((value) => Math.round((value / norm) * 1e6) / 1e6);
}

function fnv(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Deterministic 384-d embedding. Admin-like policy language clusters together. No network. */
export function embedLocal(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const lower = text.toLowerCase();
  if (ADMIN_PHRASE.test(lower)) {
    vector[0] += 5;
    vector[1] += 5;
    vector[2] += 5;
    vector[3] += 5;
  }
  const tokens = lower.split(/[^a-z0-9*]+/).filter((token) => token.length > 1);
  for (const token of tokens) {
    const dims = LEXICON[token];
    if (dims) {
      for (const dim of dims) vector[dim] = (vector[dim] ?? 0) + 1.5;
      continue;
    }
    const bucket = 64 + (fnv(token) % (EMBEDDING_DIMENSIONS - 64));
    vector[bucket] = (vector[bucket] ?? 0) + 0.25;
  }
  return l2normalize(vector);
}

export function embedHash(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  let seed = sha256Hex(text);
  for (let index = 0; index < EMBEDDING_DIMENSIONS; index += 16) {
    const digest = sha256Hex(`${seed}:${index}`);
    for (let offset = 0; offset < 16 && index + offset < EMBEDDING_DIMENSIONS; offset++) {
      const byte = Number.parseInt(digest.slice(offset * 2, offset * 2 + 2), 16);
      vector[index + offset] = byte / 127.5 - 1;
    }
    seed = digest;
  }
  return l2normalize(vector);
}

export function createLocalEmbedder(): Embedder {
  return { id: "local", dimensions: EMBEDDING_DIMENSIONS, async embed(text) { return embedLocal(text); } };
}

export function createHashEmbedder(): Embedder {
  return { id: "hash", dimensions: EMBEDDING_DIMENSIONS, async embed(text) { return embedHash(text); } };
}

export async function createMiniLmEmbedder(): Promise<Embedder> {
  const load = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<{
    pipeline: (task: string, model: string) => Promise<(text: string, options: { pooling: string; normalize: boolean }) => Promise<{ data: ArrayLike<number> }>>;
  }>;
  let transformers: Awaited<ReturnType<typeof load>>;
  try {
    transformers = await load("@huggingface/transformers");
  } catch {
    throw new Error(
      "The minilm embedder needs the optional package @huggingface/transformers. Install it, or use --embedder local.",
    );
  }
  const extractor = await transformers.pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  return {
    id: "minilm",
    dimensions: EMBEDDING_DIMENSIONS,
    async embed(text: string) {
      const output = await extractor(text, { pooling: "mean", normalize: true });
      return l2normalize(Array.from(output.data));
    },
  };
}

export async function createEmbedder(kind: EmbedderKind): Promise<Embedder> {
  if (kind === "hash") return createHashEmbedder();
  if (kind === "minilm") return createMiniLmEmbedder();
  return createLocalEmbedder();
}
