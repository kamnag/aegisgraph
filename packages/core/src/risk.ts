import type { Privilege, RiskBreakdown, RiskInput } from "./types.js";

export const PRIVILEGE_WEIGHT: Record<Privilege, number> = {
  READ: 1,
  WRITE: 2.5,
  ADMIN: 5,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Composite blast-radius score.
 *
 * R = min(100, 0.40 * B + 0.25 * H + 0.20 * E + 0.15 * O)
 *
 * B is the reach sum of criticality * privilege weight / hop distance, clamped to 0..100.
 * H is credential hygiene (hardcoded secrets and age).
 * E is assume-role escalation.
 * O is 100 when the owner is offboarded or missing.
 */
export function blastRadiusScore(input: RiskInput): RiskBreakdown {
  const reachRaw = input.resources.reduce((sum, resource) => {
    const distance = Math.max(1, resource.distance);
    const weight = PRIVILEGE_WEIGHT[resource.privilege] ?? 1;
    return sum + (resource.criticality * weight) / distance;
  }, 0);
  const reach = clamp(reachRaw, 0, 100);

  let credentialHygiene = 0;
  if (input.hardcoded) {
    credentialHygiene = clamp(40 + input.credentialAgeDays / 2, 0, 100);
  } else if (input.credentialAgeDays > 0) {
    credentialHygiene = clamp(input.credentialAgeDays / 4, 0, 40);
  }

  const escalation =
    input.assumeHops <= 0 ? 0 : clamp(50 + 25 * (input.assumeHops - 1), 0, 100);
  const orphan = input.ownerOffboarded || !input.hasOwner ? 100 : 0;

  const score = clamp(
    0.4 * reach + 0.25 * credentialHygiene + 0.2 * escalation + 0.15 * orphan,
    0,
    100,
  );

  return {
    score: Math.round(score * 10) / 10,
    reach: Math.round(reach * 10) / 10,
    credentialHygiene: Math.round(credentialHygiene * 10) / 10,
    escalation: Math.round(escalation * 10) / 10,
    orphan,
    reachRaw: Math.round(reachRaw * 10) / 10,
  };
}
