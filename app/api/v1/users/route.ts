import { hash } from "@node-rs/argon2";
import { Prisma, UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { db } from "@/lib/db";
import { createUserSchema } from "@/lib/schemas/users";

const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const publicUser = (user: { id: string; name: string; email: string; role: UserRole; isActive: boolean; createdAt: Date; lastLoginAt: Date | null }) => ({
  id: user.id, name: user.name, email: user.email, role: user.role, is_active: user.isActive,
  created_at: user.createdAt.toISOString(), last_login_at: user.lastLoginAt?.toISOString() ?? null,
});

async function owner(request: NextRequest, requestId: string) {
  const user = await getSessionUser(request);
  if (!user) return { error: jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401) };
  if (user.role !== "OWNER") return { error: jsonError(requestId, "FORBIDDEN", "Only an owner can manage users.", 403) };
  return { user };
}

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    const access = await owner(request, requestId);
    if (access.error) return access.error;
    const users = await db.user.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }, { email: "asc" }], select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, lastLoginAt: true } });
    const response = jsonData(requestId, users.map(publicUser));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "Users could not be loaded.", 500);
  }
}

export async function POST(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const access = await owner(request, requestId);
    if (access.error) return access.error;
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Check the user fields.", 422, validationDetails(parsed.error.issues));
    if (await db.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } })) return jsonError(requestId, "EMAIL_EXISTS", "A user with this email already exists.", 409);
    const passwordHash = await hash(parsed.data.password, HASH_OPTIONS);
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { name: parsed.data.name, email: parsed.data.email, passwordHash, role: UserRole.STAFF } });
      await tx.auditLog.create({ data: { entityType: "USER", entityId: created.id, action: "USER_CREATE", userId: access.user.id, afterJson: { id: created.id, name: created.name, email: created.email, role: created.role, is_active: created.isActive } } });
      return created;
    });
    return jsonData(requestId, publicUser(user), 201);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return jsonError(requestId, "EMAIL_EXISTS", "A user with this email already exists.", 409);
    return jsonError(requestId, "INTERNAL", "The user could not be created.", 500);
  }
}
