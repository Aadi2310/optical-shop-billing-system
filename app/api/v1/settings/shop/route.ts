import { AuditEntityType, Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { shopSettingsSchema, type ShopSettingsInput } from "@/lib/schemas/shop-settings";

function toDto(settings: {
  shopName: string;
  address: string;
  mobileNumbers: string[];
  phone: string;
  billPrefix: string;
  footerNotes: string;
  termsText: string;
  lensOptions: Prisma.JsonValue;
  updatedAt: Date;
}) {
  return {
    shop_name: settings.shopName,
    address: settings.address,
    mobile_numbers: settings.mobileNumbers,
    phone: settings.phone,
    bill_prefix: settings.billPrefix,
    footer_notes: settings.footerNotes,
    terms_text: settings.termsText,
    lens_options: settings.lensOptions,
    updated_at: settings.updatedAt.toISOString(),
  };
}

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const settings = await db.shopSettings.findUnique({ where: { id: 1 } });
    if (!settings) return jsonError(requestId, "INTERNAL", "Shop settings are not initialized.", 500);
    const response = jsonData(requestId, toDto(settings));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

export async function PUT(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only the owner can edit shop settings.", 403);

    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422);
    }
    const parsed = shopSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return jsonError(requestId, "VALIDATION_FAILED", "Check the shop settings fields.", 422, validationDetails(parsed.error.issues));
    }

    const updated = await updateSettings(user.id, parsed.data);
    return jsonData(requestId, toDto(updated));
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

async function updateSettings(userId: string, input: ShopSettingsInput) {
  const data = {
    shopName: input.shop_name,
    address: input.address,
    mobileNumbers: input.mobile_numbers,
    phone: input.phone,
    billPrefix: input.bill_prefix,
    footerNotes: input.footer_notes,
    termsText: input.terms_text,
    lensOptions: input.lens_options as Prisma.InputJsonValue,
    updatedById: userId,
  };

  return db.$transaction(async (tx) => {
    const before = await tx.shopSettings.findUnique({ where: { id: 1 } });
    if (!before) throw new Error("Shop settings are not initialized.");
    const after = await tx.shopSettings.update({ where: { id: 1 }, data });
    await tx.auditLog.create({
      data: {
        entityType: AuditEntityType.SETTINGS,
        entityId: "1",
        action: "SETTINGS_UPDATE",
        userId,
        beforeJson: toDto(before) as Prisma.InputJsonValue,
        afterJson: toDto(after) as Prisma.InputJsonValue,
      },
    });
    return after;
  });
}
