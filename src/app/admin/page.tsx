import { auth, signOut } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
import { redirect, notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
export default async function Portal() {
  if (!getEnv().FLAG_ADMIN_PORTAL) notFound();
  const result = await requireRole((await auth())?.user?.id, "ADMIN");
  if (result.status === 401) redirect("/login");
  if (result.status !== 200) notFound();
  return (
    <main className="m-auto space-y-5 p-8">
      <h1 className="text-2xl">Welcome, {result.staff.name}</h1>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/login" });
        }}
      >
        <button className="rounded-full border px-6 py-2">Sign out</button>
      </form>
    </main>
  );
}

export const dynamic = "force-dynamic";
