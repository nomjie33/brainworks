import { activeStaff, ownsEnrollment, type Role } from "@/server/repositories/auth.repository";
export async function requireRole(id: string | undefined, role: Role, enrollmentId?: string) {
  const staff = id ? await activeStaff(id) : null;
  if (!staff) return { status: 401 as const };
  if (staff.role !== role) return { status: 403 as const };
  if (
    role === "TUTOR" &&
    enrollmentId !== undefined &&
    !(await ownsEnrollment(enrollmentId, staff.id))
  )
    return { status: 404 as const };
  return { status: 200 as const, staff: { id: staff.id, name: staff.name, role: staff.role } };
}
