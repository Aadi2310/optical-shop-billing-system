import { UserRole } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as listCustomers } from "@/app/api/v1/customers/route";
import { GET as lookupCustomer } from "@/app/api/v1/customers/lookup/route";
import { GET as getCustomer, PATCH as patchCustomer } from "@/app/api/v1/customers/[id]/route";
import { GET as getBills } from "@/app/api/v1/customers/[id]/bills/route";
import { GET as getPrescriptions } from "@/app/api/v1/customers/[id]/prescriptions/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser, sessionCookie } from "./helpers";

afterAll(async () => { await db.$disconnect(); });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

describe("customers API", () => {
  it("searches, looks up normalized mobile, and returns customer history", async () => {
    const owner = await createUser(UserRole.OWNER);
    const mobile = `9${Date.now().toString().slice(-9)}`;
    const customer = await db.customer.create({ data: { name: "Aarav Deshmukh", mobile } });
    const cookie = await sessionCookie(owner);
    const list = await listCustomers(new NextRequest("http://localhost/api/v1/customers?q=Aarav", { headers: { Cookie: `optical_session=${cookie}` } }));
    expect(list.status).toBe(200);
    const listed = await list.json();
    expect(listed.data).toContainEqual(expect.objectContaining({ id: customer.id, name: "Aarav Deshmukh", mobile }));
    const lookup = await lookupCustomer(new NextRequest(`http://localhost/api/v1/customers/lookup?mobile=%2B91%20${mobile}`, { headers: { Cookie: `optical_session=${cookie}` } }));
    await expect(lookup.json()).resolves.toMatchObject({ data: { id: customer.id, bill_count: 0, total_spent: "0.00" } });
    await expect((await getCustomer(await authenticatedRequest(`customers/${customer.id}`, owner), context(customer.id))).json()).resolves.toMatchObject({ data: { id: customer.id, total_spent: "0.00", recent_bills: [], prescriptions: [] } });
    await expect((await getBills(await authenticatedRequest(`customers/${customer.id}/bills`, owner), context(customer.id))).json()).resolves.toMatchObject({ data: [] });
    expect((await getBills(await authenticatedRequest("customers/not-a-uuid/bills", owner), context("not-a-uuid"))).status).toBe(404);
    expect((await getBills(await authenticatedRequest(`customers/${customer.id}/bills?page=0`, owner), context(customer.id))).status).toBe(422);
    expect((await getBills(new NextRequest(`http://localhost/api/v1/customers/${customer.id}/bills`), context(customer.id))).status).toBe(401);
    await expect((await getPrescriptions(await authenticatedRequest(`customers/${customer.id}/prescriptions`, owner), context(customer.id))).json()).resolves.toMatchObject({ data: [] });
  });

  it("restricts customer edits to owners and rejects duplicate mobiles", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const suffix = Date.now().toString().slice(-9);
    const first = await db.customer.create({ data: { name: "First Person", mobile: `9${suffix}` } });
    const second = await db.customer.create({ data: { name: "Second Person", mobile: `8${suffix}` } });
    expect((await patchCustomer(await authenticatedRequest(`customers/${first.id}`, staff, "PATCH", { name: "Updated Name" }), context(first.id))).status).toBe(403);
    const conflict = await patchCustomer(await authenticatedRequest(`customers/${first.id}`, owner, "PATCH", { mobile: second.mobile.trim() }), context(first.id));
    expect(conflict.status).toBe(409);
    const update = await patchCustomer(await authenticatedRequest(`customers/${first.id}`, owner, "PATCH", { name: "Updated Name" }), context(first.id));
    await expect(update.json()).resolves.toMatchObject({ data: { name: "Updated Name" } });
  });
});
