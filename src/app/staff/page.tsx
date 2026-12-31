import { auth } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
export const dynamic = "force-dynamic";
export default async function Staff() {
  const id = (await auth())?.user?.id;
  if (!id) return <main>Signed out</main>;
  const admin = await requireRole(id, "ADMIN");
  const tutor = await requireRole(id, "TUTOR");
  return (
    <main>
      Private synthetic session. Admin {admin.status}. Tutor {tutor.status}.
    </main>
  );
}
