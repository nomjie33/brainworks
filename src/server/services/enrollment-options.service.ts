import { readOptions } from "@/server/repositories/enrollment-options.repository";
import { listTutors, listOfferings } from "./catalog.service";
export async function enrollmentOptions() {
  const [tutors, groups] = await Promise.all([listTutors(), listOfferings()]);
  if (!groups.ok || (!tutors.ok && tutors.error.code !== "CATALOG_EMPTY")) return null;
  try {
    return { ...(await readOptions()), tutors: tutors.ok ? tutors.data : [], groups: groups.data };
  } catch {
    return null;
  }
}
export type Options = NonNullable<Awaited<ReturnType<typeof enrollmentOptions>>>;
