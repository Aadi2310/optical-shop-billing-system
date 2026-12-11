import { UserRole } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { GET as dashboard } from "@/app/api/v1/dashboard/overview/route";
import { POST as createBill } from "@/app/api/v1/bills/route";
import { POST as cancelBill } from "@/app/api/v1/bills/[id]/cancel/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => { await db.$disconnect(); });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

describe("dashboard overview", () => {
  it("requires a session and returns current-month totals excluding a cancelled bill", async () => {
    const anonymous = await dashboard(new NextRequest("http://localhost/api/v1/dashboard/overview"));
    expect(anonymous.status).toBe(401);

    const owner = await createUser(UserRole.OWNER);
    const initialResponse = await dashboard(await authenticatedRequest("dashboard/overview", owner));
    const initial = (await initialResponse.json()).data;
    const input = {
      customer_name: "Dashboard Customer", salutation: "MR", mobile: `8${randomInt(100000000, 1000000000)}`, order_date: today(),
      frame_model: "", prescription: { right: { distance: { sph: "", cyl: "", axis: "" }, near: { sph: "", cyl: "", axis: "" } }, left: { distance: { sph: "", cyl: "", axis: "" }, near: { sph: "", cyl: "", axis: "" } } },
      lens_type_code: "PG", lens_description: "", items: { frame: "100.00", glass: "200.00", others: "50.00", others_description: "" }, advance: { amount: "50.00", method: "CASH" },
    };
    const createResponse = await createBill(await authenticatedRequest("bills", owner, "POST", input, { "Idempotency-Key": randomUUID() }));
    expect(createResponse.status).toBe(201);
    const bill = (await createResponse.json()).data;

    const before = await dashboard(await authenticatedRequest("dashboard/overview", owner));
    expect(before.status).toBe(200);
    const beforeData = (await before.json()).data;
    expect(beforeData).toMatchObject({ company: { email: owner.email }, bill_count: expect.any(Number), revenue_slices: [{ id: "frame" }, { id: "glass" }, { id: "others" }] });
    expect(Number(beforeData.sales) - Number(initial.sales)).toBe(350);
    expect(Number(beforeData.collected) - Number(initial.collected)).toBe(50);
    expect(Number(beforeData.pending_balance) - Number(initial.pending_balance)).toBe(300);
    expect(beforeData.revenue_slices.map((slice: { value: number }, index: number) => slice.value - initial.revenue_slices[index].value)).toEqual([100, 200, 50]);

    const cancelled = await cancelBill(await authenticatedRequest(`bills/${bill.id}/cancel`, owner, "POST", { reason: "Dashboard exclusion check" }), { params: Promise.resolve({ id: bill.id }) });
    expect(cancelled.status).toBe(200);
    const after = await dashboard(await authenticatedRequest("dashboard/overview", owner));
    const afterData = (await after.json()).data;
    expect(afterData.sales).toBe(initial.sales);
    expect(afterData.collected).toBe(initial.collected);
    expect(afterData.pending_balance).toBe(initial.pending_balance);
    expect(afterData.bill_count).toBe(initial.bill_count);
    expect(afterData.revenue_slices.map((slice: { value: number }) => slice.value)).toEqual(initial.revenue_slices.map((slice: { value: number }) => slice.value));
  });

  it("returns a generic internal error when dashboard data cannot be read", async () => {
    const owner = await createUser(UserRole.OWNER);
    const settingsRead = vi.spyOn(db.shopSettings, "findUnique").mockRejectedValueOnce(new Error("private database detail"));
    const response = await dashboard(await authenticatedRequest("dashboard/overview", owner));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "INTERNAL", message: "Dashboard data could not be loaded." } });
    settingsRead.mockRestore();
  });
});
