import { centerSettings } from "@/server/services/center";
import Link from "next/link";
import { auth } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
import { notFound, redirect } from "next/navigation";
import { getEnv } from "@/lib/env";
import StudentList from "./StudentList";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!getEnv().FLAG_TUTOR_PORTAL) notFound();
  const access = await requireRole((await auth())?.user?.id, "TUTOR");
  if (access.status === 401) redirect("/login");
  if (access.status !== 200) notFound();
  return (
    <main className="min-h-screen bg-slate-50 p-5 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl space-y-5">
        <nav className="flex justify-between font-semibold text-blue-900 underline">
          <Link href="/tutor">← Student pool</Link>
          <Link href="/tutor/calendar">My calendar</Link>
        </nav>
        <h1 className="text-3xl font-bold">My students</h1>
        <StudentList zone={(await centerSettings()).timeZone} />
      </div>
    </main>
  );
}
