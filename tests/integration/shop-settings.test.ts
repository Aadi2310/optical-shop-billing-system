import { UserRole } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { GET, PUT } from "@/app/api/v1/settings/shop/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => {
  await db.$disconnect();
});

describe("shop settings API", () => {
  it("allows the owner to update all settings and writes an audit snapshot", async () => {
    const owner = await createUser(UserRole.OWNER);
    const before = await GET(await authenticatedRequest("settings/shop", owner));
    expect(before.status).toBe(200);

    const payload = await before.json().then((body) => body.data);
    payload.shop_name = "Parigh Opticals Test";
    payload.address = "28, Ganesh Apartment, Ring Road, Nagpur";
    payload.mobile_numbers = ["9764106266", "9764176266"];
    payload.phone = "2286945";
    payload.bill_prefix = "PX";
    payload.footer_notes = "Keep your bill for collection.";
    payload.terms_text = "Orders are subject to the shop's printed terms.";
    payload.lens_options = [
      { code: "WHITE", label: "WHITE" },
      { code: "PG", label: "P.G. Plus" },
    ];
    delete payload.updated_at;

    const response = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", payload));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      data: {
        shop_name: "Parigh Opticals Test",
        bill_prefix: "PX",
        footer_notes: "Keep your bill for collection.",
        terms_text: "Orders are subject to the shop's printed terms.",
        lens_options: [{ code: "WHITE", label: "WHITE" }, { code: "PG", label: "P.G. Plus" }],
      },
    });

    const audit = await db.auditLog.findFirst({
      where: { entityType: "SETTINGS", entityId: "1", userId: owner.id, action: "SETTINGS_UPDATE" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).toBeTruthy();
    expect(audit?.beforeJson).toBeTruthy();
    expect(audit?.afterJson).toMatchObject({ shop_name: "Parigh Opticals Test", bill_prefix: "PX" });
  });

  it("lets staff view settings but rejects settings edits", async () => {
    const staff = await createUser(UserRole.STAFF);
    const getResponse = await GET(await authenticatedRequest("settings/shop", staff));
    expect(getResponse.status).toBe(200);
    const current = (await getResponse.json()).data;
    const settingsBefore = await db.shopSettings.findUniqueOrThrow({ where: { id: 1 } });
    const auditBefore = await db.auditLog.count({ where: { entityType: "SETTINGS", entityId: "1" } });

    const response = await PUT(await authenticatedRequest("settings/shop", staff, "PUT", current));
    expect(response.status).toBe(403);
    const settingsAfter = await db.shopSettings.findUniqueOrThrow({ where: { id: 1 } });
    const auditAfter = await db.auditLog.count({ where: { entityType: "SETTINGS", entityId: "1" } });
    expect(settingsAfter).toEqual(settingsBefore);
    expect(auditAfter).toBe(auditBefore);
  });

  it("rejects over-limit notes and invalid lens option sets", async () => {
    const owner = await createUser(UserRole.OWNER);
    const getResponse = await GET(await authenticatedRequest("settings/shop", owner));
    const baseline = (await getResponse.json()).data;
    delete baseline.updated_at;

    const longFooter = { ...baseline, footer_notes: "n".repeat(201) };
    const footerResponse = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", longFooter));
    expect(footerResponse.status).toBe(422);
    await expect(footerResponse.json()).resolves.toMatchObject({ error: { code: "VALIDATION_FAILED", details: { fields: { footer_notes: expect.any(String) } } } });

    const longTerms = { ...baseline, terms_text: "t".repeat(601) };
    const termsResponse = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", longTerms));
    expect(termsResponse.status).toBe(422);

    const longLabel = { ...baseline, lens_options: [{ code: "LONG", label: "L".repeat(25) }] };
    const labelResponse = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", longLabel));
    expect(labelResponse.status).toBe(422);

    const duplicateLabels = { ...baseline, lens_options: [{ code: "A", label: "P.G." }, { code: "B", label: "p.g." }] };
    const duplicateResponse = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", duplicateLabels));
    expect(duplicateResponse.status).toBe(422);

    const tooManyOptions = {
      ...baseline,
      lens_options: Array.from({ length: 13 }, (_, index) => ({ code: `OPT_${index}`, label: `Lens ${index}` })),
    };
    const optionsResponse = await PUT(await authenticatedRequest("settings/shop", owner, "PUT", tooManyOptions));
    expect(optionsResponse.status).toBe(422);
  });
});
