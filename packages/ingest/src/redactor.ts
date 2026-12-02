import { sha256Hex } from "@aegisgraph/core";

const SECRET_PATTERNS = [
  /AKIA[0-9A-Z]{16}/,
  /ASIA[0-9A-Z]{16}/,
  /sk_live_[A-Za-z0-9]+/,
  /sk_test_[A-Za-z0-9]+/,
  /sk-[A-Za-z0-9]{16,}/,
  /ak_live_[A-Za-z0-9_]+/,
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /xox[baprs]-[A-Za-z0-9-]+/,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

/** A `${VAR}` or GitHub `${{ secrets.NAME }}` reference, not the secret itself. */
export function isSecretReference(value: string): boolean {
  const trimmed = value.trim();
  return /^\{\{[\s\S]+\}\}$/.test(trimmed) || /^\$\{\{[\s\S]+\}\}$/.test(trimmed) || /^\$\{[A-Za-z0-9_]+\}$/.test(trimmed);
}

export function looksLikeSecret(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 12 || isSecretReference(trimmed)) return false;
  return SECRET_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/** SHA-256 of the secret. The plaintext is not retained. */
export function fingerprintSecret(value: string): string {
  return sha256Hex(value.trim());
}
