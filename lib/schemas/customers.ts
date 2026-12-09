import { z } from "zod";

export function normalizeMobile(value: string) {
  let digits = value.replace(/[\s-]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export const mobileSchema = z.string().trim().transform(normalizeMobile).refine((value) => /^[6-9][0-9]{9}$/.test(value), "Enter a valid 10-digit Indian mobile number.");
export const customerNameSchema = z.string().transform((value) => value.normalize("NFC").trim()).pipe(
  z.string().min(1).max(80).regex(/^[\p{L}\p{M} .'-]+$/u, "Use letters, spaces, dots, apostrophes or hyphens only."),
);

export const customerPatchSchema = z.object({
  name: customerNameSchema.optional(),
  mobile: mobileSchema.optional(),
}).strict().refine((value) => value.name !== undefined || value.mobile !== undefined, "Provide a name or mobile number.");

