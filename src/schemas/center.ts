import { z } from "zod";
export const centerZones = [
  "Asia/Manila",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Bangkok",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Kolkata",
  "Asia/Dubai",
  "UTC",
] as const;
export const centerSchema = z
  .object({
    timeZone: z.enum(centerZones),
    onlineAllDay: z.boolean().optional(),
    operatingStartMinute: z.number().int().min(0).max(1410).multipleOf(30),
    operatingEndMinute: z.number().int().min(30).max(1440).multipleOf(30),
  })
  .strict()
  .refine((c) => c.operatingStartMinute < c.operatingEndMinute, { path: ["operatingEndMinute"] });
