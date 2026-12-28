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
export const adminCommand = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("list"),
    q: z.string().trim().max(160).default(""),
    status: z.union([z.enum(statuses), z.literal("")]).default(""),
    offset: z.coerce.number().int().min(0).max(10000000).default(0),
  }),
  z.object({ kind: z.literal("rates") }),
  z.object({ kind: z.literal("settings") }),
  z.object({
    kind: z.literal("instructions"),
    paymentInstructions: z.string().trim().min(1).max(4000),
  }),
  z.object({ kind: z.literal("rate"), id: text, hourlyRate: amount }),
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
