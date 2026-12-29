import { adminRead } from "@/server/repositories/admin.repository";
import { adminCommand } from "@/schemas/admin";
export async function directoryDashboard() {
  try {
    const [t, c, o] = await Promise.all([
      adminRead({ kind: "tutors" }),
      adminRead({ kind: "categories" }),
      adminRead({ kind: "rates" }),
    ]);
    if ("tutors" in t && "categories" in c && "offerings" in o) return { ...t, ...c, ...o };
  } catch {
    return null;
  }
  return null;
}
export async function dashboard(query: unknown, pricing: boolean) {
  try {
    if (pricing) {
      const rates = await adminRead({ kind: "rates" });
      const settings = await adminRead({ kind: "settings" });
      if ("offerings" in rates && "paymentInstructions" in settings)
        return { kind: "pricing" as const, ...rates, ...settings };
    } else {
      const cmd = adminCommand.parse({ ...(query as object), kind: "list" });
      if (cmd.kind !== "list") return null;
      const result = await adminRead(cmd);
      if ("enrollments" in result) return { kind: "list" as const, ...result, offset: cmd.offset };
    }
  } catch {
    return null;
  }
  return null;
}
export async function branchDashboard() {
  const result = await adminRead({ kind: "branches" });
  if ("branches" in result) return result.branches;
  throw Error("Unable to load branches");
}
