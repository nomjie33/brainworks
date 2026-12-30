import { centerSettings } from "@/server/services/center";
import { auth, signOut } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
import { redirect, notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { readPool, assignedNames } from "@/server/repositories/tutor-pool";
import StudentPool from "./StudentPool";
import Link from "next/link";
export default async function Portal() {
  if (!getEnv().FLAG_TUTOR_PORTAL) notFound();
  const result = await requireRole((await auth())?.user?.id, "TUTOR");
  if (result.status === 401) redirect("/login");
  if (result.status !== 200) notFound();
  const pool = await readPool(result.staff.id);
  const students = await assignedNames(result.staff.id);
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl">Welcome, {result.staff.name}</h1>
          <Link
            className="rounded-full bg-blue-900 px-5 py-3 font-semibold text-white"
            href="/tutor/calendar"
          >
            My calendar
          </Link>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button className="rounded-full border px-6 py-2">Sign out</button>
          </form>
        </header>
        <p className="text-sm text-slate-600">
          Student pool · All times in {(await centerSettings()).timeZone}
        </p>
        <StudentPool requestedMe={pool.requestedMe} others={pool.others} />
        <section className="space-y-3">
          <h2 className="text-xl font-bold">
            <Link href="/tutor/students" className="text-blue-900 underline">
              My students
            </Link>
          </h2>
          {!students.length && <p>No assigned students yet.</p>}
          {students.map((s) => (
            <p key={s.id} className="rounded-xl bg-white p-4">
              {s.name}
            </p>
          ))}
        </section>
      </div>
    </main>
  );
}

export const dynamic = "force-dynamic";
