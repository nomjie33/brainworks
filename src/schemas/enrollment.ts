import { z } from "zod";
const name = z.string().trim().min(1).max(160);
const email = z.email().max(254).toLowerCase();
const phone = z
  .string()
  .regex(/^[+0-9 ()-]{7,25}$/)
  .refine((v) => v.replace(/\D/g, "").length >= 7);
export const enrollment = z
  .object({
    firstName: name,
    lastName: name,
    email,
    phone,
    gradeLevel: name,
    school: z.string().trim().max(160).optional(),
    consent: z.literal("yes"),
    notes: z.string().trim().max(160).optional(),
    preferredTutorId: z.string().max(160).optional(),
    offeringIds: z
      .array(name)
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length),
    purchasedHours: z.number().min(1).max(200).multipleOf(0.5),
    startDate: z.iso.date(),
    cadence: z.enum(["WEEKLY", "BIWEEKLY"]),
    slots: z
      .array(
        z.object({ dayOfWeek: z.int().min(1).max(7), startMinute: z.int(), endMinute: z.int() }),
      )
      .min(1)
      .max(100),
    submissionKey: z.uuid(),
  })
  .and(
    z.discriminatedUnion("isMinor", [
      z.object({
        isMinor: z.literal(true),
        guardianName: name,
        guardianRelation: name,
        guardianEmail: email,
        guardianPhone: phone,
      }),
      z.object({ isMinor: z.literal(false) }),
    ]),
  )
  .and(
    z.discriminatedUnion("deliveryMode", [
      z.object({ deliveryMode: z.literal("ONLINE") }),
      z.object({ deliveryMode: z.literal("IN_PERSON"), branchId: name }),
    ]),
  );
export type Enrollment = z.infer<typeof enrollment>;
