import { centerSettings } from "@/server/services/center";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getEnv } from "@/lib/env";
import { requireRole } from "@/server/services/access.service";
import { auth } from "@/server/services/auth";
import Calendar from "./Calendar";
export const dynamic = "force-dynamic";
export default async function CalendarPage() {
  if (!getEnv().FLAG_TUTOR_PORTAL) notFound();
  const access = await requireRole((await auth())?.user?.id, "TUTOR");
  if (access.status === 401) redirect("/login");
  if (access.status !== 200) notFound();
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 md:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <nav className="flex justify-between font-semibold text-blue-800 underline">
          <Link href="/tutor">← Student pool</Link>
          <Link href="/tutor/students">My students</Link>
        </nav>
        <h1 className="text-3xl font-bold">My calendar</h1>
        <Calendar center={await centerSettings()} initialTime={new Date().getTime()} />
      </div>
    </main>
  );
}
