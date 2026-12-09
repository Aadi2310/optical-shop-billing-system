import { createHash } from "node:crypto";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, { count: number; expiresAt: number }>();

function keyFor(ip: string, email: string) {
  return createHash("sha256").update(`${ip}\0${email}`).digest("hex");
}

export function consumeLoginAttempt(ip: string, email: string, now = Date.now()) {
  for (const [key, record] of attempts) if (record.expiresAt <= now) attempts.delete(key);
  const key = keyFor(ip, email);
  const current = attempts.get(key);
  if (!current || current.expiresAt <= now) {
    attempts.set(key, { count: 1, expiresAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (current.count >= MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.expiresAt - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearLoginAttempts(ip: string, email: string) {
  attempts.delete(keyFor(ip, email));
}
