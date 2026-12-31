import { getHealth } from "@/server/services/health.service";
export const dynamic = "force-dynamic";
export default async function Home() {
  const health = await getHealth();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Brainworks</h1>
      <p>Private staging · Enrollment and staff access closed</p>
      <p>Database {health.db === "ok" ? "connected" : "offline"}</p>
      <p>Build {health.version}</p>
    </main>
  );
}
