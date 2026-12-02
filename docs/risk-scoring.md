# Blast-radius score

Every non-human identity gets a score from 0 to 100:

```text
R = min(100, 0.40 * B + 0.25 * H + 0.20 * E + 0.15 * O)
```

`aegis score` computes it and writes `risk_score` onto each `NHIdentity`. The components are also printed so a high score can be explained without opening the formula.

## Components

All four components are clamped to 0..100 before the weights are applied.

**B, reach.** For each resource the identity can permit, add `criticality * privilegeWeight / distance`. Privilege weights are 1 for READ, 2.5 for WRITE, and 5 for ADMIN. Distance is the number of `CAN_ASSUME` hops plus one, so a policy bound directly to the identity is distance 1. The sum is then clamped to 100.

**H, credential hygiene.** If any granting credential is hardcoded, `H = min(100, 40 + ageDays / 2)`. A 240-day hardcoded key saturates at 100. A credential that is only referenced contributes `min(40, ageDays / 4)`. No credential contributes 0.

**E, escalation.** 0 when the identity cannot assume another identity. Otherwise `min(100, 50 + 25 * (hops - 1))` where `hops` is the longest `CAN_ASSUME` chain, capped at 4 in the query.

**O, orphan.** 100 when an owning human is `OFFBOARDED` or when nobody owns the identity. 0 when an `ACTIVE` owner exists and none are offboarded.

## Worked example

An identity can reach one production resource of criticality 10 with ADMIN privilege, two hops away:

```text
B = min(100, 10 * 5 / 2) = 25
```

It is granted by a hardcoded credential that is 240 days old:

```text
H = min(100, 40 + 240 / 2) = 100
```

It can assume one other identity, and its owner is offboarded:

```text
E = 50
O = 100
R = 0.40*25 + 0.25*100 + 0.20*50 + 0.15*100 = 60
```

That example is locked in `packages/core/src/risk.test.ts`.

## What the score is not

The score is not a finding. NHIM-001 can fire on an identity with a moderate score if the path is specifically an agent reaching production PII. A high score with no finding means the identity is broadly privileged or unowned, which is still worth a look, but it did not match a detection rule.
