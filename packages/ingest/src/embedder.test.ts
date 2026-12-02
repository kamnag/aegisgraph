import { cosineSimilarity, EMBEDDING_DIMENSIONS } from "@aegisgraph/core";
import { describe, expect, it } from "vitest";
import { embedHash, embedLocal } from "./embedder.js";

const ADMIN =
  "AdministratorAccess allows all actions on all resources. AdministratorAccess. Actions: *. Resources: *";
const SHADOW =
  "Allow all actions across billing, IAM, and S3 buckets. bi-readonly-analytics. Actions: billing:*, iam:*, s3:*. Resources: *";
const DOCS = "Search the public documentation bucket";
const SERVICE = "Read and write the payments service bucket Actions: s3:GetObject, s3:PutObject";

describe("embedLocal", () => {
  it("clusters administrator language and separates ordinary policies", () => {
    const admin = embedLocal(ADMIN);
    const shadow = embedLocal(SHADOW);
    expect(admin).toHaveLength(EMBEDDING_DIMENSIONS);
    const similarity = cosineSimilarity(admin, shadow);
    expect(similarity).toBeGreaterThan(0.84);
    expect(similarity).toBeLessThan(0.97);
    expect(cosineSimilarity(admin, embedLocal(DOCS))).toBeLessThan(0.55);
    expect(cosineSimilarity(admin, embedLocal(SERVICE))).toBeLessThan(0.7);
  });

  it("is deterministic", () => {
    expect(embedLocal(SHADOW)).toEqual(embedLocal(SHADOW));
    expect(embedHash("stripe")).toEqual(embedHash("stripe"));
    expect(embedHash("stripe")).not.toEqual(embedHash("other"));
  });
});
