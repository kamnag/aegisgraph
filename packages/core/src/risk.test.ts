import { describe, expect, it } from "vitest";
import { blastRadiusScore } from "./risk.js";

describe("blastRadiusScore", () => {
  it("matches the documented worked example", () => {
    // One ADMIN prod resource (criticality 10) two hops away: B = 10 * 5 / 2 = 25.
    // Hardcoded credential aged 240 days: H = min(100, 40 + 120) = 100.
    // One assume hop: E = 50.
    // Offboarded owner: O = 100.
    // R = 0.40*25 + 0.25*100 + 0.20*50 + 0.15*100 = 10 + 25 + 10 + 15 = 60.
    const result = blastRadiusScore({
      resources: [{ criticality: 10, privilege: "ADMIN", distance: 2 }],
      hardcoded: true,
      credentialAgeDays: 240,
      assumeHops: 1,
      ownerOffboarded: true,
      hasOwner: true,
    });
    expect(result.reach).toBe(25);
    expect(result.credentialHygiene).toBe(100);
    expect(result.escalation).toBe(50);
    expect(result.orphan).toBe(100);
    expect(result.score).toBe(60);
  });

  it("scores a least-privilege identity with an active owner near zero", () => {
    const result = blastRadiusScore({
      resources: [{ criticality: 1, privilege: "READ", distance: 1 }],
      hardcoded: false,
      credentialAgeDays: 0,
      assumeHops: 0,
      ownerOffboarded: false,
      hasOwner: true,
    });
    expect(result.score).toBe(0.4);
    expect(result.orphan).toBe(0);
    expect(result.escalation).toBe(0);
  });

  it("treats a missing owner as orphaned and clamps the total at 100", () => {
    const result = blastRadiusScore({
      resources: [
        { criticality: 10, privilege: "ADMIN", distance: 1 },
        { criticality: 10, privilege: "ADMIN", distance: 1 },
        { criticality: 10, privilege: "ADMIN", distance: 1 },
      ],
      hardcoded: true,
      credentialAgeDays: 400,
      assumeHops: 4,
      ownerOffboarded: false,
      hasOwner: false,
    });
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.orphan).toBe(100);
    expect(result.reach).toBe(100);
  });
});
