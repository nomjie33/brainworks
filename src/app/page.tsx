import { getEnv } from "@/lib/env";
export const dynamic = "force-dynamic";
export default function Home() {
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
