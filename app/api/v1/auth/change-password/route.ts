import { hash, verify } from "@node-rs/argon2";
import { NextRequest } from "next/server";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { changePasswordSchema } from "@/lib/schemas/auth";

const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function POST(request: NextRequest) {
  const requestId = newRequestId();
  try {
    return await changePassword(request, requestId);
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

async function changePassword(request: NextRequest, requestId: string) {
  if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
  if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
  const user = await getSessionUser(request);
  if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422);
  }
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return jsonError(requestId, "VALIDATION_FAILED", "Check the password fields.", 422, validationDetails(parsed.error.issues));
  }

  const current = await db.user.findUnique({ where: { id: user.id } });
  if (!current || !current.isActive) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
  if (!(await verify(current.passwordHash, parsed.data.currentPassword))) {
    return jsonError(requestId, "VALIDATION_FAILED", "The current password is incorrect.", 422, {
      fields: { currentPassword: "The current password is incorrect." },
    });
  }

  const passwordHash = await hash(parsed.data.newPassword, HASH_OPTIONS);
  await db.user.update({
    where: { id: current.id },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  const response = jsonData(requestId, { password_changed: true });
  clearSessionCookie(response);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
