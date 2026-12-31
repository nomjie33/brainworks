import { stagingChecks } from "@/server/services/staging";
import { getHealth } from "@/server/services/health.service";
export const dynamic = "force-dynamic";
export default async function Home() {
  const [health, [smtp, redis]] = await Promise.all([getHealth(), stagingChecks()]);
  const widgetConfigured =
    /^0x[\w-]{22}$/.test(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "") &&
    /^0x[\w-]{33}$/.test(process.env.TURNSTILE_SECRET ?? "");
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Brainworks</h1>
      <p>Private staging · Enrollment and staff access closed</p>
      <p>Database and permissions {health.db === "ok" ? "verified" : "unverified"}</p>
      <p>SMTP login {smtp ? "verified" : "unverified"}</p>
      <p>Upstash {redis ? "verified" : "unverified"}</p>
      <p>Turnstile keys {widgetConfigured ? "configured" : "missing"}</p>
      <p>Build {health.version}</p>
    </main>
  );
}
