import { PaymentMethod } from "@prisma/client";
import Decimal from "decimal.js";
import { z } from "zod";

const amount = z.string().trim().superRefine((value, context) => {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    context.addIssue({ code: "custom", message: "Use an amount with up to two decimal places." });
    return;
  }
  const parsed = new Decimal(value);
  if (!parsed.gt(0)) context.addIssue({ code: "custom", message: "Payment must be greater than zero." });
  if (parsed.gt("9999999.99")) context.addIssue({ code: "custom", message: "Payment exceeds the supported amount." });
}).transform((value) => new Decimal(value).toFixed(2));

export const addPaymentSchema = z.object({
  amount,
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
}).strict();

export const voidPaymentSchema = z.object({
  reason: z.string().trim().min(3, "Enter at least 3 characters.").max(200, "Reason cannot exceed 200 characters."),
}).strict();
