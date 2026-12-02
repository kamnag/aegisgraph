import { describe, expect, it } from "vitest";
import { fingerprintSecret, isSecretReference, looksLikeSecret } from "./redactor.js";

describe("redactor", () => {
  it("fingerprints known secret shapes and never echoes them", () => {
    const samples = [
      "sk_live_51AcmeFintechDemoKeyDoNotUse0000000000000001",
      "ak_live_legacy_ci_demo_key_do_not_use_0001",
      "eyJhbGciOiJub25lIn0.eyJzdWIiOiJiaWxsaW5nLWJvdCJ9.signaturedemo",
      "AKIAIOSFODNN7EXAMPLE",
      "ghp_1234567890abcdefghijklmnopqrstuv",
    ];
    for (const sample of samples) {
      expect(looksLikeSecret(sample)).toBe(true);
      const fingerprint = fingerprintSecret(sample);
      expect(fingerprint).toHaveLength(64);
      expect(fingerprint).not.toContain(sample);
    }
  });

  it("ignores references and short strings", () => {
    expect(isSecretReference("${DOCS_TOKEN}")).toBe(true);
    expect(isSecretReference("${{ secrets.AWS_KEY }}")).toBe(true);
    expect(looksLikeSecret("${{ secrets.AWS_KEY }}")).toBe(false);
    expect(looksLikeSecret("short")).toBe(false);
    expect(looksLikeSecret("payments-service")).toBe(false);
  });
});
