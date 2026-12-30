import { centerSchema } from "./center";
import { z } from "zod";
export const statuses = [
  "SUBMITTED",
  "PAYMENT_CONFIRMED",
  "ASSIGNED",
  "COMPLETED",
  "CANCELLED",
] as const;
const text = z.string().trim().min(1).max(160);
const amount = z
  .union([z.number(), z.string()])
  .transform(String)
  .pipe(
    z
      .string()
      .regex(/^\d{1,8}(\.\d{1,2})?$/)
      .refine((n) => Number(n) > 0),
  );
const branch = {
  name: text,
  address: z.string().trim().min(1).max(500),
  capacity: z.number().int().positive().max(2147483647),
  active: z.boolean(),
};
const entry = { name: text, active: z.boolean().default(true) };
const change = { id: text, name: text.optional(), active: z.boolean().optional() };
export const adminCommand = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("tutors") }),
  z.object({ kind: z.literal("categories") }),
  z.strictObject({
    kind: z.literal("createTutor"),
    ...entry,
    email: z.email().max(254).toLowerCase(),
  }),
  z.strictObject({ kind: z.literal("editTutor"), ...change }),
  z.strictObject({ kind: z.literal("createCategory"), ...entry }),
  z.strictObject({ kind: z.literal("editCategory"), ...change }),
  z.strictObject({
    kind: z.literal("createOffering"),
    ...entry,
    categoryId: text,
    hourlyRate: amount,
  }),
  z.object({ kind: z.literal("branches") }),
  z
    .object({ kind: z.literal("createBranch"), ...branch, active: branch.active.default(true) })
    .strict(),
  z
    .object(branch)
    .partial()
    .extend({ kind: z.literal("editBranch"), id: text })
    .strict(),
  z.object({
    kind: z.literal("list"),
    q: z.string().trim().max(160).default(""),
    status: z.union([z.enum(statuses), z.literal("")]).default(""),
    offset: z.coerce.number().int().min(0).max(10000000).default(0),
  }),
  z.object({ kind: z.literal("rates") }),
  z.object({ kind: z.literal("settings") }),
  z.strictObject({ kind: z.literal("center"), center: centerSchema }),
  z.object({
    kind: z.literal("instructions"),
    paymentInstructions: z.string().trim().min(1).max(4000),
  }),
  z.strictObject({
    kind: z.literal("rate"),
    ...change,
    hourlyRate: amount.optional(),
    categoryId: text.optional(),
  }),
  z.object({
    kind: z.literal("payment"),
    id: text,
    amount,
    method: text,
    reference: text,
    paidAt: z.iso.datetime({ offset: true }).refine((v) => Date.parse(v) <= Date.now()),
  }),
]);
export type AdminCommand = z.infer<typeof adminCommand>;
