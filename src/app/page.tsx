import { getEnv } from "@/lib/env";
export const dynamic = "force-dynamic";
export default async function Home() {
  if (process.env.BRAINWORKS_NETLIFY_TEST === "true") {
    const { getHealth } = await import("@/server/services/health.service");
    const health = await getHealth().catch(() => null);
    const { rehearsalStatus } = await import("@/server/repositories/drill");
    return (
      <main className="grid min-h-screen place-content-center gap-4 bg-blue-50 p-6 text-center text-slate-900">
        <h1 className="font-serif text-4xl font-bold text-blue-900">Brainworks</h1>
        <p>Hosting test · Enrollment is closed.</p>
        <p>Database {health?.status === "ok" ? "connected" : "unavailable"}</p>
        <p>{await rehearsalStatus()}</p>
        <p className="text-sm">Build {process.env.BRAINWORKS_TEST_COMMIT}</p>
      </main>
    );
  }
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Brainworks</h1>
      {getEnv().FLAG_PUBLIC_ENROLLMENT ? (
        <a className="rounded-full bg-blue-900 px-6 py-3 text-white" href="/enroll">
          Request a tutor
        </a>
      ) : (
        <p className="text-zinc-600 dark:text-zinc-400">Tutoring enrollment is coming soon.</p>
      )}
    </main>
  );
}
