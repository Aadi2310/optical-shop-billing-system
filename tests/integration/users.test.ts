import { UserRole } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { GET as listUsers, POST as createManagedUser } from "@/app/api/v1/users/route";
import { PATCH as updateManagedUser } from "@/app/api/v1/users/[id]/route";
import { GET as currentSession } from "@/app/api/v1/auth/me/route";
import { db } from "@/lib/db";
import { createUser, authenticatedRequest, sessionCookie, TEST_PASSWORD } from "./helpers";
import { SESSION_COOKIE } from "@/lib/auth";

afterAll(async () => { await db.$disconnect(); });

describe("owner user management", () => {
  it("allows owners to create staff and update accounts while revoking old sessions", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const newEmail = `new-staff-${randomUUID()}@integration.invalid`;
    expect((await listUsers(await authenticatedRequest("users", staff))).status).toBe(403);
    expect((await createManagedUser(await authenticatedRequest("users", staff, "POST", { name: "New Staff", email: "new-staff@example.invalid", password: "Staff_password_123" }))).status).toBe(403);

    const createdResponse = await createManagedUser(await authenticatedRequest("users", owner, "POST", { name: "  New Staff  ", email: newEmail.toUpperCase(), password: "Staff_password_123" }));
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()).data as { id: string; name: string; email: string; role: string; is_active: boolean };
    expect(created).toMatchObject({ name: "New Staff", email: newEmail, role: "STAFF", is_active: true });
    expect(createdResponse.headers.get("set-cookie")).toBeNull();
    const stored = await db.user.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.passwordHash).not.toBe("Staff_password_123");
    expect((await db.auditLog.findFirst({ where: { entityId: created.id, action: "USER_CREATE" } }))?.userId).toBe(owner.id);

    const token = await sessionCookie({ id: staff.id, role: staff.role, tokenVersion: staff.tokenVersion });
    const update = await updateManagedUser(await authenticatedRequest(`users/${staff.id}`, owner, "PATCH", { name: "Updated Staff", password: "Replacement_password_123" }), { params: Promise.resolve({ id: staff.id }) });
    expect(update.status).toBe(200);
    expect((await update.json()).data).toMatchObject({ name: "Updated Staff", role: "STAFF", is_active: true });
    const oldSession = await currentSession(new NextRequest("http://localhost/api/v1/auth/me", { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }));
    expect(oldSession.status).toBe(401);
    expect(await db.auditLog.count({ where: { entityId: staff.id, action: "USER_UPDATE", userId: owner.id } })).toBe(1);
    const listed = await listUsers(await authenticatedRequest("users", owner));
    const listedJson = await listed.json();
    expect(listedJson.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: created.id, email: newEmail })]));
    expect(JSON.stringify(listedJson)).not.toContain("passwordHash");
  });

  it("blocks changes that would remove the last active owner", async () => {
    const owner = await createUser(UserRole.OWNER);
    const otherActiveOwners = await db.user.findMany({ where: { role: "OWNER", isActive: true, id: { not: owner.id } }, select: { id: true } });
    try {
      await db.user.updateMany({ where: { id: { in: otherActiveOwners.map(({ id }) => id) } }, data: { isActive: false } });
      const response = await updateManagedUser(await authenticatedRequest(`users/${owner.id}`, owner, "PATCH", { role: "STAFF" }), { params: Promise.resolve({ id: owner.id }) });
      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({ error: { code: "LAST_OWNER" } });
    } finally {
      await db.user.updateMany({ where: { id: { in: otherActiveOwners.map(({ id }) => id) } }, data: { isActive: true } });
    }
  });

  it("rejects malformed user data and protects the collection from unauthenticated access", async () => {
    expect((await listUsers(new NextRequest("http://localhost/api/v1/users"))).status).toBe(401);
    const owner = await createUser(UserRole.OWNER);
    const invalid = await createManagedUser(await authenticatedRequest("users", owner, "POST", { name: "", email: "bad", password: "short" }));
    expect(invalid.status).toBe(422);
    const duplicate = await createManagedUser(await authenticatedRequest("users", owner, "POST", { name: "Duplicate", email: owner.email, password: TEST_PASSWORD }));
    expect(duplicate.status).toBe(409);
  });
});
