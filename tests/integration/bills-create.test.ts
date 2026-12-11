import { UserRole } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { POST as createBill } from "@/app/api/v1/bills/route";
import { GET as getBill } from "@/app/api/v1/bills/[id]/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => { await db.$disconnect(); });
function mobile() { return `9${randomInt(100000000, 1000000000)}`; }
function payload(name: string, phone = mobile()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { customer_name: name, salutation: "MR", mobile: phone, order_date: `${date.year}-${date.month}-${date.day}`, frame_model: "RB 3447", prescription: { right: { distance: { sph: "-1.25", cyl: "-0.75", axis: 90.5 }, near: { sph: "", cyl: "", axis: "" } }, left: { distance: { sph: "-1.00", cyl: "-0.50", axis: 85.25 }, near: { sph: "", cyl: "", axis: "" } } }, lens_type_code: "PG", lens_description: "", items: { frame: "1500.00", glass: "2200.00", others: "0.00", others_description: "" }, advance: { amount: "1000.00", method: "UPI" } };
}
async function post(user: Awaited<ReturnType<typeof createUser>>, body: unknown, key = randomUUID()) {
  const request = await authenticatedRequest("bills", user, "POST", body, { "Idempotency-Key": key });
  return createBill(request);
}

describe("create bill transaction", () => {
  it("creates customer, prescription, three items, advance and audit atomically", async () => {
    const owner = await createUser(UserRole.OWNER);
    const input = payload("Rahul Deshmukh");
    const key = randomUUID();
    const response = await post(owner, input, key);
    expect(response.status).toBe(201);
    const result = (await response.json()).data;
    expect(result).toMatchObject({ customer: { name: input.customer_name, mobile: input.mobile }, total: "3700.00", paid: "1000.00", balance: "2700.00", lens_type: { code: "PG", label: expect.any(String) } });
    expect(result.bill_number).toMatch(/^[A-Z0-9]+\/\d{4}-\d{2}\/\d{5}$/);
    expect(result.items).toHaveLength(3);
    expect(result.prescription.right.distance).toEqual({ sph: "-1.25", cyl: "-0.75", axis: 90.5 });
    expect(result.prescription.left.distance).toEqual({ sph: "-1.00", cyl: "-0.50", axis: 85.25 });
    const [bill, audit, keyRow] = await Promise.all([
      db.bill.findUniqueOrThrow({ where: { id: result.id }, include: { items: true, payments: true, prescription: true } }),
      db.auditLog.findFirst({ where: { entityType: "BILL", entityId: result.id, action: "CREATE" } }),
      db.idempotencyKey.findUnique({ where: { key } }),
    ]).then((values) => values);
    expect(bill.items).toHaveLength(3);
    expect(bill.payments).toHaveLength(1);
    expect(bill.prescription?.patientName).toBe(input.customer_name);
    expect(bill.prescription?.rDistAxis?.toFixed(2)).toBe("90.50");
    expect(bill.prescription?.lDistAxis?.toFixed(2)).toBe("85.25");
    expect(audit).toBeTruthy();
    expect(keyRow?.billId).toBe(result.id);
    const detail = await getBill(await authenticatedRequest(`bills/${result.id}`, owner), { params: Promise.resolve({ id: result.id }) });
    expect(detail.status).toBe(200);
    await expect(detail.json()).resolves.toMatchObject({ data: { id: result.id, bill_number: result.bill_number, prescription: { right: { distance: { sph: "-1.25", cyl: "-0.75", axis: 90.5 } }, left: { distance: { sph: "-1.00", cyl: "-0.50", axis: 85.25 } } } } });
  });

  it("serializes duplicate saves and rejects a changed body for the same key", async () => {
    const staff = await createUser(UserRole.STAFF);
    const input = payload("Retry Customer");
    const key = randomUUID();
    const [first, second] = await Promise.all([post(staff, input, key), post(staff, input, key)]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    const [firstBody, secondBody] = await Promise.all([first.json(), second.json()]);
    expect(firstBody.data.id).toBe(secondBody.data.id);
    expect([first.headers.get("Idempotent-Replay"), second.headers.get("Idempotent-Replay")]).toContain("true");
    expect(await db.idempotencyKey.count({ where: { key } })).toBe(1);
    const mismatch = await post(staff, { ...input, customer_name: "Different Name" }, key);
    expect(mismatch.status).toBe(422);
    await expect(mismatch.json()).resolves.toMatchObject({ error: { code: "IDEMPOTENCY_MISMATCH" } });
  });

  it("keeps family member bill and prescription names separate for a shared mobile", async () => {
    const owner = await createUser(UserRole.OWNER);
    const phone = mobile();
    const one = await post(owner, payload("Rahul Deshmukh", phone));
    const two = await post(owner, payload("Aarav Deshmukh", phone));
    const a = (await one.json()).data;
    const b = (await two.json()).data;
    expect(a.customer.id).toBe(b.customer.id);
    expect(a.bill_number).not.toBe(b.bill_number);
    expect(a.customer.name).toBe("Rahul Deshmukh");
    expect(b.customer.name).toBe("Aarav Deshmukh");
    expect(await db.customerPrescription.findUniqueOrThrow({ where: { billId: b.id } }).then((row) => row.patientName)).toBe("Aarav Deshmukh");
    expect(await db.customer.findUniqueOrThrow({ where: { id: b.customer.id } }).then((row) => row.name)).toBe("Aarav Deshmukh");
  });

  it("allocates unique contiguous numbers for concurrent requests", async () => {
    const settings = await db.shopSettings.findUniqueOrThrow({ where: { id: 1 } });
    const prefix = `T${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    await db.shopSettings.update({ where: { id: 1 }, data: { billPrefix: prefix } });
    try {
      const owner = await createUser(UserRole.OWNER);
      const names = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth", "Thirteenth", "Fourteenth", "Fifteenth", "Sixteenth", "Seventeenth", "Eighteenth", "Nineteenth", "Twentieth"];
      const responses = await Promise.all(names.map((name) => post(owner, payload(`Concurrent ${name}`))));
      const failures = await Promise.all(responses.filter((response) => response.status !== 201).map(async (response) => `${response.status}: ${await response.text()}`));
      expect(failures).toEqual([]);
      const numbers = await Promise.all(responses.map(async (response) => (await response.json()).data.bill_number as string));
      const sequences = numbers.map((number) => Number(number.split("/").at(-1))).sort((a, b) => a - b);
      expect(new Set(numbers).size).toBe(20);
      expect(sequences.at(-1)! - sequences[0]!).toBe(19);
    } finally {
      await db.shopSettings.update({ where: { id: 1 }, data: { billPrefix: settings.billPrefix } });
    }
  });

  it("rejects invalid axis pairs and advance above total before writing", async () => {
    const owner = await createUser(UserRole.OWNER);
    const input = payload("Invalid Optical");
    input.prescription.right.distance.axis = null as never;
    const invalidAxis = await post(owner, input);
    expect(invalidAxis.status).toBe(422);
    const tooMuch = await post(owner, { ...payload("Advance Optical"), advance: { amount: "3700.01", method: "CASH" } });
    expect(tooMuch.status).toBe(422);
  });

  it("limits staff back-dating to seven days and allows an owner to back-date further", async () => {
    const staff = await createUser(UserRole.STAFF);
    const owner = await createUser(UserRole.OWNER);
    const input = payload("Backdated Customer");
    const oldDate = new Date(`${input.order_date}T00:00:00.000Z`);
    oldDate.setUTCDate(oldDate.getUTCDate() - 8);
    input.order_date = oldDate.toISOString().slice(0, 10);
    expect((await post(staff, input)).status).toBe(422);
    const ownerResult = await post(owner, input);
    expect(ownerResult.status).toBe(201);
    expect((await ownerResult.json()).data.order_date).toBe(input.order_date);
  });

});

