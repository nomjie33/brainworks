import { readTutors, readOfferings } from "@/server/repositories/catalog.repository";
import { z } from "zod";
const item = z.object({ id: z.string().min(1), name: z.string().trim().min(1) });
const categories = item.extend({ offerings: z.array(item).min(1) });
export type PublicCategory = z.infer<typeof categories>;
export type PublicTutor = z.infer<typeof item>;
async function load<T>(read: () => Promise<unknown>, schema: z.ZodType<T>) {
  try {
    const data = z.array(schema).parse(await read());
    if (data.length) return { ok: true as const, data };
    return {
      ok: false as const,
      error: {
        code: "CATALOG_EMPTY",
        message: "No active choices are available. Please contact the center.",
      },
    };
  } catch {
    return {
      ok: false as const,
      error: {
        code: "CATALOG_UNAVAILABLE",
        message: "Unable to load choices. Please try again shortly.",
      },
    };
  }
}
export const listTutors = () => load(readTutors, item);
export const listOfferings = () => load(readOfferings, categories);
