import { hash, verify } from "@node-rs/argon2";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { SESSION_SECONDS, setSessionCookie, signSession } from "@/lib/auth";
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/login-rate-limit";
import { loginSchema } from "@/lib/schemas/auth";

const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const GENERIC_LOGIN_MESSAGE = "Invalid email or password.";
let dummyHashPromise: Promise<string> | undefined;

function clientIp(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function lockedResponse(requestId: string) {
  return jsonError(requestId, "ACCOUNT_LOCKED", "Account is locked. Try again in 15 minutes.", 423);
}

export async function POST(request: NextRequest) {
  const requestId = newRequestId();
  try {
    return await handleLogin(request, requestId);
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

async function handleLogin(request: NextRequest, requestId: string) {
  if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
  if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422);
  }
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return jsonError(requestId, "VALIDATION_FAILED", "Check the email and password fields.", 422, validationDetails(parsed.error.issues));
  }

  const { email, password } = parsed.data;
  const ip = clientIp(request);
  const rate = consumeLoginAttempt(ip, email);
  if (!rate.allowed) {
    const response = jsonError(requestId, "RATE_LIMITED", "Too many login attempts. Try again later.", 429);
    response.headers.set("Retry-After", String(rate.retryAfterSeconds));
    return response;
  }

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.isActive) {
    dummyHashPromise ??= hash("invalid-login-timing-only", HASH_OPTIONS);
    await verify(await dummyHashPromise, password);
    return jsonError(requestId, "UNAUTHENTICATED", GENERIC_LOGIN_MESSAGE, 401);
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) return lockedResponse(requestId);

  if (!(await verify(user.passwordHash, password))) {
    await db.$executeRaw`
      UPDATE "users"
      SET "failed_login_count" = "failed_login_count" + 1,
          "locked_until" = CASE
            WHEN "failed_login_count" + 1 >= 5 THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes'
            ELSE "locked_until"
          END
      WHERE "id" = ${user.id}::uuid
    `;
    const current = await db.user.findUnique({ where: { id: user.id }, select: { lockedUntil: true } });
    if (current?.lockedUntil && current.lockedUntil > new Date()) return lockedResponse(requestId);
    return jsonError(requestId, "UNAUTHENTICATED", GENERIC_LOGIN_MESSAGE, 401);
  }

  await db.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  clearLoginAttempts(ip, email);
  const token = await signSession(user);
  const response = jsonData(requestId, {
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
  setSessionCookie(response, token);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Session-Max-Age", String(SESSION_SECONDS));
  return response;
}
