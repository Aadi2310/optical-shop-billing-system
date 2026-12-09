import { z } from "zod";

export const lensOptionSchema = z.object({
  code: z.string().regex(/^[A-Z0-9_]{1,24}$/, "Use an uppercase option code."),
  label: z.string().trim().min(1).max(24),
}).strict();

export const shopSettingsSchema = z.object({
  shop_name: z.string().trim().min(1).max(80),
  address: z.string().trim().min(1),
  mobile_numbers: z.array(z.string().trim().regex(/^[6-9][0-9]{9}$/)).min(1),
  phone: z.string().trim().min(1).max(20),
  bill_prefix: z.string().regex(/^[A-Z0-9]{1,10}$/),
  footer_notes: z.string().max(200),
  terms_text: z.string().max(600),
  lens_options: z.array(lensOptionSchema).min(1).max(12),
}).strict().superRefine((settings, context) => {
  const codes = new Set<string>();
  const labels = new Set<string>();
  settings.lens_options.forEach((option, index) => {
    if (codes.has(option.code)) {
      context.addIssue({ code: "custom", path: ["lens_options", index, "code"], message: "Option codes must be unique." });
    }
    if (labels.has(option.label.toLowerCase())) {
      context.addIssue({ code: "custom", path: ["lens_options", index, "label"], message: "Lens labels must be unique." });
    }
    codes.add(option.code);
    labels.add(option.label.toLowerCase());
  });
});

export type ShopSettingsInput = z.infer<typeof shopSettingsSchema>;
