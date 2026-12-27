import { redirect } from "next/navigation";
import { auth } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
export default async function Staff() {
  const id = (await auth())?.user?.id;
  if (!id) redirect("/login");
  const check = await requireRole(id, "ADMIN");
  redirect(check.status === 200 ? "/admin" : "/tutor");
}
