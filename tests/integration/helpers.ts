import { hash } from "@node-rs/argon2";
import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { signSession, SESSION_COOKIE } from "@/lib/auth";

const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const TEST_PASSWORD = "Test_password_123";
export const TEST_IP = "192.0.2.55";

if (!process.env.DATABASE_URL?.includes("optical_billing_test")) {
  throw new Error("Integration tests require DATABASE_URL to point to optical_billing_test.");
}

export async function createUser(role: UserRole = UserRole.OWNER, password = TEST_PASSWORD) {
  const id = randomUUID();
  return db.user.create({
    data: {
      id,
      email: `${id}@integration.invalid`,
      name: "Integration User",
      passwordHash: await hash(password, HASH_OPTIONS),
      role,
    },
  });
}

export function requestWithJson(path: string, body: unknown, ip = TEST_IP, cookie?: string) {
  return new NextRequest(`http://localhost/api/v1/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "optical-web",
      "X-Forwarded-For": ip,
      ...(cookie ? { Cookie: `${SESSION_COOKIE}=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

export async function sessionCookie(user: { id: string; role: string; tokenVersion: number }) {
  return signSession(user);
}

export async function authenticatedRequest(path: string, user: { id: string; role: string; tokenVersion: number }, method = "GET", body?: unknown, extraHeaders: Record<string, string> = {}) {
  const token = await sessionCookie(user);
  return new NextRequest(`http://localhost/api/v1/${path}`, {
    method,
    headers: {
      Cookie: `${SESSION_COOKIE}=${token}`,
      ...(method !== "GET" ? { "Content-Type": "application/json", "X-Requested-With": "optical-web" } : {}),
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
