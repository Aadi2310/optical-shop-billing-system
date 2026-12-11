import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as changePassword } from "@/app/api/v1/auth/change-password/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE } from "@/lib/auth";
import { createUser, requestWithJson, TEST_PASSWORD } from "./helpers";

beforeAll(() => {
  if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET) < 32) {
    throw new Error("Set a 32-byte JWT_SECRET for integration tests.");
  }
});

afterAll(async () => {
  await db.$disconnect();
});

describe("authentication API", () => {
  it("rejects malformed login requests before checking credentials", async () => {
    const missingCsrf = new NextRequest("http://localhost/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "x@example.invalid", password: "x" }) });
    expect((await login(missingCsrf)).status).toBe(403);
    const wrongType = requestWithJson("auth/login", { email: "x@example.invalid", password: "password" });
    wrongType.headers.set("content-type", "text/plain");
    expect((await login(wrongType)).status).toBe(415);
    const malformed = new NextRequest("http://localhost/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web" }, body: "{" });
    expect((await login(malformed)).status).toBe(422);
    expect((await login(requestWithJson("auth/login", { email: "invalid", password: "short" }))).status).toBe(422);
  });

  it("logs in, reads the current session, and logs out", async () => {
    const user = await createUser();
    const response = await login(requestWithJson("auth/login", { email: user.email, password: TEST_PASSWORD }));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(response.headers.get("set-cookie")).toMatch(/Secure/i);
    expect(response.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
    expect(response.headers.get("set-cookie")).toMatch(/Max-Age=28800/i);
    const token = response.cookies.get(SESSION_COOKIE)?.value;
    expect(token).toBeTruthy();

    const session = await me(new NextRequest("http://localhost/api/v1/auth/me", {
      headers: { Cookie: `${SESSION_COOKIE}=${token}` },
    }));
    expect(session.status).toBe(200);
    await expect(session.json()).resolves.toMatchObject({ data: { user: { id: user.id, role: "OWNER" } } });

    const logoutResponse = await logout(new NextRequest("http://localhost/api/v1/auth/logout", {
      method: "POST",
      headers: { "X-Requested-With": "optical-web", Cookie: `${SESSION_COOKIE}=${token}` },
    }));
    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.headers.get("set-cookie")).toMatch(/Max-Age=0/i);
  });

  it("uses the same login error for unknown emails and wrong passwords", async () => {
    const user = await createUser();
    const wrong = await login(requestWithJson("auth/login", { email: user.email, password: "wrong-password" }, "192.0.2.56"));
    const unknown = await login(requestWithJson("auth/login", { email: "unknown@integration.invalid", password: "wrong-password" }, "192.0.2.57"));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    await expect(wrong.json()).resolves.toMatchObject({ error: { message: "Invalid email or password." } });
    await expect(unknown.json()).resolves.toMatchObject({ error: { message: "Invalid email or password." } });
  });

  it("locks an account after five failed passwords", async () => {
    const user = await createUser();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await login(requestWithJson("auth/login", { email: user.email, password: "wrong-password" }, "192.0.2.58"));
      statuses.push(response.status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 423]);
    const locked = await login(requestWithJson("auth/login", { email: user.email, password: TEST_PASSWORD }, "192.0.2.58"));
    expect(locked.status).toBe(423);
    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.failedLoginCount).toBe(5);
    expect(stored.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
  });

  it("increments token_version on password change and rejects the old session", async () => {
    const user = await createUser();
    const loginResponse = await login(requestWithJson("auth/login", { email: user.email, password: TEST_PASSWORD }, "192.0.2.59"));
    const token = loginResponse.cookies.get(SESSION_COOKIE)?.value;
    expect(token).toBeTruthy();

    const changeResponse = await changePassword(requestWithJson(
      "auth/change-password",
      { currentPassword: TEST_PASSWORD, newPassword: "New_test_password_456" },
      "192.0.2.59",
      token,
    ));
    expect(changeResponse.status).toBe(200);
    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.tokenVersion).toBe(1);
    const oldSession = await me(new NextRequest("http://localhost/api/v1/auth/me", {
      headers: { Cookie: `${SESSION_COOKIE}=${token}` },
    }));
    expect(oldSession.status).toBe(401);

    const newLogin = await login(requestWithJson("auth/login", { email: user.email, password: "New_test_password_456" }, "192.0.2.60"));
    expect(newLogin.status).toBe(200);
  });

  it("rejects password changes without the CSRF header", async () => {
    const user = await createUser(UserRole.OWNER);
    const token = (await login(requestWithJson("auth/login", { email: user.email, password: TEST_PASSWORD }, "192.0.2.61"))).cookies.get(SESSION_COOKIE)?.value;
    const request = requestWithJson("auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: "New_test_password_456" }, "192.0.2.61", token);
    request.headers.delete("x-requested-with");
    const response = await changePassword(request);
    expect(response.status).toBe(403);
  });

  it("validates password changes, rejects a wrong current password and enforces JSON", async () => {
    const user = await createUser(UserRole.OWNER);
    const token = (await login(requestWithJson("auth/login", { email: user.email, password: TEST_PASSWORD }, "192.0.2.62"))).cookies.get(SESSION_COOKIE)?.value;
    const wrongType = requestWithJson("auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: "New_test_password_456" }, "192.0.2.62", token);
    wrongType.headers.set("content-type", "text/plain");
    expect((await changePassword(wrongType)).status).toBe(415);
    const noSession = requestWithJson("auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: "New_test_password_456" });
    expect((await changePassword(noSession)).status).toBe(401);
    const malformed = new NextRequest("http://localhost/api/v1/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web", Cookie: `${SESSION_COOKIE}=${token}` }, body: "{" });
    expect((await changePassword(malformed)).status).toBe(422);
    expect((await changePassword(requestWithJson("auth/change-password", { currentPassword: "wrong-password", newPassword: "New_test_password_456" }, "192.0.2.62", token))).status).toBe(422);
    expect((await changePassword(requestWithJson("auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: "short" }, "192.0.2.62", token))).status).toBe(422);
  });
});
