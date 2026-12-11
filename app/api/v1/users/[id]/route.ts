import { hash } from "@node-rs/argon2";
import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { db } from "@/lib/db";
import { updateUserSchema } from "@/lib/schemas/users";

const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
type Context = { params: Promise<{ id: string }> };
const publicUser = (user: { id: string; name: string; email: string; role: "OWNER" | "STAFF"; isActive: boolean; createdAt: Date; lastLoginAt: Date | null }) => ({ id: user.id, name: user.name, email: user.email, role: user.role, is_active: user.isActive, created_at: user.createdAt.toISOString(), last_login_at: user.lastLoginAt?.toISOString() ?? null });

class UserUpdateError extends Error { constructor(readonly code: string, readonly status: number, message: string) { super(message); } }

export async function PATCH(request: NextRequest, context: Context) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const actor = await getSessionUser(request);
    if (!actor) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (actor.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can manage users.", 403);
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return jsonError(requestId, "NOT_FOUND", "User not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Check the user fields.", 422, validationDetails(parsed.error.issues));
    const input = parsed.data;
    const passwordHash = input.password ? await hash(input.password, HASH_OPTIONS) : undefined;
    const user = await db.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ locked: number }>>`SELECT 1::int AS locked FROM pg_advisory_xact_lock(971305, 1)`;
      const before = await tx.user.findUnique({ where: { id } });
      if (!before) throw new UserUpdateError("NOT_FOUND", 404, "User not found.");
      const nextRole = input.role ?? before.role;
      const nextActive = input.is_active ?? before.isActive;
      if (before.role === "OWNER" && before.isActive && (nextRole !== "OWNER" || !nextActive)) {
        const otherOwners = await tx.user.count({ where: { id: { not: id }, role: "OWNER", isActive: true } });
        if (otherOwners === 0) throw new UserUpdateError("LAST_OWNER", 409, "The last active owner cannot be deactivated or changed to staff.");
      }
      const updated = await tx.user.update({ where: { id }, data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        ...(passwordHash ? { passwordHash } : {}),
        ...(passwordHash ? { failedLoginCount: 0, lockedUntil: null } : {}),
        ...(input.role !== undefined && input.role !== before.role || input.is_active !== undefined && input.is_active !== before.isActive || passwordHash ? { tokenVersion: { increment: 1 } } : {}),
      } });
      const beforeSafe = { name: before.name, email: before.email, role: before.role, is_active: before.isActive };
      const afterSafe = { name: updated.name, email: updated.email, role: updated.role, is_active: updated.isActive, password_reset: Boolean(passwordHash) };
      await tx.auditLog.create({ data: { entityType: "USER", entityId: id, action: "USER_UPDATE", userId: actor.id, beforeJson: beforeSafe, afterJson: afterSafe } });
      return updated;
    });
    return jsonData(requestId, publicUser(user));
  } catch (error) {
    if (error instanceof UserUpdateError) return jsonError(requestId, error.code, error.message, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return jsonError(requestId, "NOT_FOUND", "User not found.", 404);
    return jsonError(requestId, "INTERNAL", "The user could not be updated.", 500);
  }
}
