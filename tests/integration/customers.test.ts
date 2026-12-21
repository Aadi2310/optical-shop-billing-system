import { UserRole } from "@prisma/client";
import { randomInt } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as listCustomers } from "@/app/api/v1/customers/route";
import { GET as exportCustomers } from "@/app/api/v1/customers/export/route";
import { DELETE as deleteCustomerHistory } from "@/app/api/v1/customers/[id]/history/route";
import { GET as lookupCustomer } from "@/app/api/v1/customers/lookup/route";
import { GET as getCustomer, PATCH as patchCustomer } from "@/app/api/v1/customers/[id]/route";
import { GET as getBills } from "@/app/api/v1/customers/[id]/bills/route";
import { GET as getPrescriptions } from "@/app/api/v1/customers/[id]/prescriptions/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser, sessionCookie } from "./helpers";

afterAll(async () => { await db.$disconnect(); });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const testMobile = (prefix: string) => `${prefix}${randomInt(100_000_000, 1_000_000_000)}`;

describe("customers API", () => {
  it("searches, looks up normalized mobile, and returns customer history", async () => {
    const owner = await createUser(UserRole.OWNER);
    const mobile = testMobile("9");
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
    const first = await db.customer.create({ data: { name: "First Person", mobile: testMobile("9") } });
    const second = await db.customer.create({ data: { name: "Second Person", mobile: testMobile("8") } });
    expect((await patchCustomer(await authenticatedRequest(`customers/${first.id}`, staff, "PATCH", { name: "Updated Name" }), context(first.id))).status).toBe(403);
    const conflict = await patchCustomer(await authenticatedRequest(`customers/${first.id}`, owner, "PATCH", { mobile: second.mobile.trim() }), context(first.id));
    expect(conflict.status).toBe(409);
    const update = await patchCustomer(await authenticatedRequest(`customers/${first.id}`, owner, "PATCH", { name: "Updated Name" }), context(first.id));
    await expect(update.json()).resolves.toMatchObject({ data: { name: "Updated Name" } });
  });

  it("filters customer records by month and year and exports matching CSV", async () => {
    const owner = await createUser(UserRole.OWNER);
    const mobile = testMobile("7");
    const createdAt = new Date(2024, 5, 15, 12);
    const customer = await db.customer.create({ data: { name: "CSV Example", mobile, createdAt } });
    const formulaCustomer = await db.customer.create({ data: { name: '=SUM("a")', mobile: testMobile("8"), createdAt } });
    const monthBoundary = await db.customer.create({ data: { name: "June Boundary", mobile: testMobile("6"), createdAt: new Date("2024-05-31T18:30:00.000Z") } });
    const cookie = await sessionCookie(owner);
    const filtered = await listCustomers(new NextRequest("http://localhost/api/v1/customers?year=2024&month=6&q=CSV", { headers: { Cookie: `optical_session=${cookie}` } }));
    expect((await filtered.json()).data).toContainEqual(expect.objectContaining({ id: customer.id }));
    expect((await listCustomers(new NextRequest("http://localhost/api/v1/customers?year=2024", { headers: { Cookie: `optical_session=${cookie}` } }))).status).toBe(422);
    const june = await listCustomers(new NextRequest("http://localhost/api/v1/customers?year=2024&month=6&q=June%20Boundary", { headers: { Cookie: `optical_session=${cookie}` } }));
    expect((await june.json()).data).toContainEqual(expect.objectContaining({ id: monthBoundary.id }));
    const may = await listCustomers(new NextRequest("http://localhost/api/v1/customers?year=2024&month=5&q=June%20Boundary", { headers: { Cookie: `optical_session=${cookie}` } }));
    expect((await may.json()).data).toEqual([]);
    const csv = await exportCustomers(new NextRequest("http://localhost/api/v1/customers/export?year=2024&month=6&q=CSV", { headers: { Cookie: `optical_session=${cookie}` } }));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const csvText = await csv.text();
    expect(csvText).toContain('"CSV Example","');
    expect(csvText).not.toContain('"=SUM');
    const allCsv = await exportCustomers(new NextRequest("http://localhost/api/v1/customers/export?year=2024&month=6" , { headers: { Cookie: `optical_session=${cookie}` } }));
    expect(await allCsv.text()).toContain(`"'=SUM(""a"")","${formulaCustomer.mobile.trim()}"`);
    expect((await exportCustomers(new NextRequest("http://localhost/api/v1/customers/export?month=13&year=2024", { headers: { Cookie: `optical_session=${cookie}` } }))).status).toBe(422);
    expect((await exportCustomers(new NextRequest("http://localhost/api/v1/customers/export"))).status).toBe(401);
  });

  it("allows only owners to delete customer bill and prescription history after typed confirmation", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const customer = await db.customer.create({ data: { name: "History Example", mobile: testMobile("6") } });
    const bill = await db.bill.create({ data: { billNumber: `T-${Date.now()}`, customerId: customer.id, customerName: customer.name, customerMobile: customer.mobile, orderDate: new Date(), totalAmount: "100.00", shopSnapshot: {}, createdById: owner.id } });
    await db.billItem.create({ data: { billId: bill.id, itemCode: "FRAME", label: "Frame", amount: "100.00", sortOrder: 1 } });
    await db.payment.create({ data: { billId: bill.id, amount: "20.00", kind: "ADVANCE", recordedById: owner.id } });
    const prescription = await db.customerPrescription.create({ data: { customerId: customer.id, billId: bill.id, patientName: customer.name, recordedOn: new Date(), rDistSph: "-1.25" } });
    await db.auditLog.create({ data: { entityType: "BILL", entityId: bill.id, action: "CREATE", userId: owner.id, afterJson: { bill_number: bill.billNumber } } });
    const req = (user: typeof owner, confirm: string) => authenticatedRequest(`customers/${customer.id}/history`, user, "DELETE", { confirm });
    expect((await deleteCustomerHistory(await req(staff, "DELETE ALL HISTORY"), context(customer.id))).status).toBe(403);
    expect((await deleteCustomerHistory(await req(owner, "wrong"), context(customer.id))).status).toBe(422);
    const response = await deleteCustomerHistory(await req(owner, "DELETE ALL HISTORY"), context(customer.id));
    expect(response.status).toBe(200);
    expect(await db.customer.findUnique({ where: { id: customer.id } })).not.toBeNull();
    expect(await db.bill.findUnique({ where: { id: bill.id } })).toBeNull();
    expect(await db.billItem.count({ where: { billId: bill.id } })).toBe(0);
    expect(await db.payment.count({ where: { billId: bill.id } })).toBe(0);
    expect(await db.customerPrescription.findUnique({ where: { id: prescription.id } })).toBeNull();
    expect(await db.auditLog.count({ where: { entityType: "BILL", entityId: bill.id } })).toBe(0);
  });
});
