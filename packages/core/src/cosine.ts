/** Cosine similarity. Returns 0 when either vector has zero magnitude. */
export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index++) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function asNumberArray(value: unknown): number[] | null {
  if (Array.isArray(value) && value.every((item) => typeof item === "number" || typeof item === "bigint")) {
    return value.map((item) => Number(item));
  }
  if (value && typeof value === "object" && "values" in value) {
    return asNumberArray((value as { values: unknown }).values);
  }
  return null;
}
