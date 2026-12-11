import { z } from "zod";

export const createUserSchema = z.object({
  name: z.string().trim().min(1).max(80).transform((value) => value.normalize("NFC")),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(256),
}).strict();

export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(80).transform((value) => value.normalize("NFC")).optional(),
  role: z.enum(["OWNER", "STAFF"]).optional(),
  is_active: z.boolean().optional(),
  password: z.string().min(10).max(256).optional(),
}).strict().refine((value) => Object.values(value).some((entry) => entry !== undefined), "Provide at least one user field to update.");
