import { dispatchPaymentReceipts } from "./payment-email.service";
import { requireRole } from "./access.service";
import { auth } from "./auth";
import { getEnv } from "@/lib/env";
import { adminCommand, type AdminCommand } from "@/schemas/admin";
import { adminRead, adminWrite, AdminConflict } from "@/server/repositories/admin.repository";
export async function adminRequest(request: Request, kind: AdminCommand["kind"], id?: string) {
  const fail = (status: number, code: string, message: string) =>
    Response.json({ error: { code, message, fields: {} } }, { status });
  try {
    if (!getEnv().FLAG_ADMIN_PORTAL) return fail(404, "DISABLED", "Portal unavailable.");
    const access = await requireRole((await auth())?.user?.id, "ADMIN");
    if (access.status !== 200) return fail(access.status, "DENIED", "Access denied.");
    const read = request.method === "GET";
    if (
      !read &&
      request.headers.get("origin") !== new URL(process.env.AUTH_URL || request.url).origin
    )
      return fail(403, "DENIED", "Invalid origin.");
    if (!read && request.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail(415, "INVALID_FORMAT", "Send JSON.");
    const raw = read
      ? Object.fromEntries(new URL(request.url).searchParams)
      : await request.json().catch(() => null);
    const parsed = adminCommand.safeParse({ ...raw, kind, ...(id !== undefined ? { id } : {}) });
    if (!parsed.success)
      return fail(
        422,
        "INVALID_FIELDS",
        "Check " +
          parsed.error.issues.map((i) => i.path.join(".")).join(", ") +
          (kind === "payment"
            ? ". Use a positive amount and a payment date no later than now."
            : "."),
      );
    const cmd = parsed.data;
    if ("id" in cmd && Object.keys(cmd).length === 2)
      return fail(422, "INVALID_FIELDS", "Choose at least one change.");
    const data =
      cmd.kind === "tutors" ||
      cmd.kind === "categories" ||
      cmd.kind === "branches" ||
      cmd.kind === "list" ||
      cmd.kind === "settings" ||
      cmd.kind === "rates"
        ? await adminRead(cmd)
        : await adminWrite(access.staff.id, cmd);
    if (cmd.kind === "payment") {
      try {
        await dispatchPaymentReceipts(cmd.id);
      } catch {
        console.error("E2 delivery pending");
      }
    }
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminConflict) {
      if (error.message === "DUPLICATE")
        return fail(409, error.message, "This email or name is already registered.");
      if (error.message === "CAPACITY_TOO_LOW")
        return fail(
          409,
          error.message,
          "Capacity is below the number of simultaneous bookings. Move those sessions first.",
        );
      if (error.message === "INVALID_STATE")
        return fail(
          409,
          error.message,
          "Only submitted requests can be confirmed. Refresh to see the latest status.",
        );
      if (error.message === "FORBIDDEN") return fail(403, error.message, "Access denied.");
      return fail(404, error.message, "Record not found.");
    }
    return fail(503, "UNAVAILABLE", "Please retry shortly.");
  }
}
