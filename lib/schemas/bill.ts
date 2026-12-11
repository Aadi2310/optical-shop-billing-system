import { PaymentMethod, Salutation } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";
import { customerNameSchema, mobileSchema } from "@/lib/schemas/customers";

const nullableText = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable().optional().transform((value) => value ?? null);
const prescriptionNumber = (minimum: number, maximum: number) => z.string().trim().transform((value) => value || null).nullable().optional().transform((value) => value ?? null).refine((value) => value === null || /^[-+]?\d+(?:\.\d{1,2})?$/.test(value), "Use a valid number with up to two decimals.").refine((value) => value === null || !/^[-+]?\d+(?:\.\d{1,2})?$/.test(value) || new Decimal(value).gte(minimum) && new Decimal(value).lte(maximum), `Value must be from ${minimum} to ${maximum}.`).refine((value) => value === null || !/^[-+]?\d+(?:\.\d{1,2})?$/.test(value) || new Decimal(value).mul(100).mod(25).isZero(), "Use 0.25 steps.");
const prescriptionAxis = z.union([z.number().finite(), z.string().trim()]).nullable().optional()
  .transform((value) => value === null || value === undefined || value === "" ? null : String(value))
  .refine((value) => value === null || /^\d+(?:\.\d{1,2})?$/.test(value) && new Decimal(value).gte(1) && new Decimal(value).lte(180), "Axis must be from 1 to 180, with up to two decimal places.")
  .transform((value) => value === null ? null : Number(new Decimal(value).toFixed(2)));
const amountSchema = z.string().trim().transform((value) => value.replace(/,/g, "")).pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Use an amount with up to two decimal places.")).transform((value) => new Decimal(value).toFixed(2)).refine((value) => new Decimal(value).lte("9999999.99"), "Amount cannot exceed 9,999,999.99.");

const eyeValue = z.object({
  sph: prescriptionNumber(-20, 20),
  cyl: prescriptionNumber(-8, 8),
  axis: prescriptionAxis,
}).strict().superRefine((pair, context) => {
  const cylIsNonZero = pair.cyl !== null && !new Decimal(pair.cyl).isZero();
  if (cylIsNonZero && pair.axis === null) context.addIssue({ code: "custom", path: ["axis"], message: "Axis is required when cylinder is non-zero." });
  if (!cylIsNonZero && pair.axis !== null) context.addIssue({ code: "custom", path: ["axis"], message: "Axis must be blank when cylinder is blank or zero." });
});

const eye = z.object({ distance: eyeValue, near: eyeValue }).strict();
const prescriptionSchema = z.object({ right: eye, left: eye }).strict().nullable().optional().transform((value) => value ?? null);
export const billFieldsSchema = z.object({
  customer_name: customerNameSchema,
  salutation: z.nativeEnum(Salutation).default(Salutation.MR),
  mobile: mobileSchema,
  order_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value, "Enter a valid date."),
  frame_model: nullableText(60),
  prescription: prescriptionSchema,
  lens_type_code: z.string().trim().max(24).transform((value) => value || null).nullable().optional().transform((value) => value ?? null),
  lens_description: nullableText(120),
  items: z.object({
    frame: amountSchema,
    glass: amountSchema,
    others: amountSchema,
    others_description: nullableText(60),
  }).strict(),
}).strict();

const totalCheck = <T extends { items: { frame: string; glass: string; others: string } }>(bill: T, context: z.RefinementCtx) => {
  const total = new Decimal(bill.items.frame).plus(bill.items.glass).plus(bill.items.others);
  if (total.lte(0)) context.addIssue({ code: "custom", path: ["items"], message: "Total must be greater than zero." });
  if (total.gt("9999999.99")) context.addIssue({ code: "custom", path: ["items"], message: "Total exceeds the supported amount." });
};

export const createBillSchema = billFieldsSchema.extend({
  advance: z.object({ amount: amountSchema, method: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH) }).strict(),
}).strict().superRefine((bill, context) => {
  totalCheck(bill, context);
  const total = new Decimal(bill.items.frame).plus(bill.items.glass).plus(bill.items.others);
  if (new Decimal(bill.advance.amount).gt(total)) context.addIssue({ code: "custom", path: ["advance", "amount"], message: "Advance cannot exceed the total." });
});

export const editBillSchema = billFieldsSchema.extend({
  revision: z.number().int().min(1),
  reason: z.string().trim().min(3, "Enter at least 3 characters.").max(200, "Reason cannot exceed 200 characters."),
}).strict().superRefine(totalCheck);

export const cancelBillSchema = z.object({
  reason: z.string().trim().min(3, "Enter at least 3 characters.").max(200, "Reason cannot exceed 200 characters."),
}).strict();

export type CreateBillInput = z.infer<typeof createBillSchema>;
export type EditBillInput = z.infer<typeof editBillSchema>;
export type PrescriptionInput = NonNullable<CreateBillInput["prescription"]>;

