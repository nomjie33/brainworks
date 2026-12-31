import { workflow } from "@/server/repositories/workflow-check";
import { clientAddress } from "@/server/services/client-address";
const origin = "https://brainworks-8tm8.netlify.app";
const headers = { "Cache-Control": "private, no-store" };
export const dynamic = "force-dynamic";
function enabled() {
  return (
    process.env.URL === origin &&
    process.env.BRAINWORKS_NETLIFY_TEST === "true" &&
    Date.now() < Date.parse("2027-01-02T00:00:00Z") &&
    process.env.ENABLE_ENROLLMENT_EMAIL !== "true"
  );
}
export function GET() {
  const key = process.env.BW_CHECK_WIDGET;
  if (!enabled() || !key || !/^0x[\w-]{22}$/.test(key))
    return new Response("Check disabled", { status: 403 });
  return new Response(
    `<!doctype html><html lang="en"><meta name="referrer" content="same-origin"><title>Private workflow test</title>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
  <main style="font:18px system-ui;margin:10vh auto;max-width:36rem"><h1>Private workflow test</h1>
  <p>Fictional three-hour enrollment. No messages or funds will be sent.</p>
  <form method="post"><div class="cf-turnstile" data-action="enroll" data-sitekey="${key}"></div>
  <button>Run isolated workflow</button></form></main></html>`,
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}
export async function POST(request: Request) {
  if (
    !enabled() ||
    request.headers.get("origin") !== origin ||
    request.headers.get("content-type") !== "application/x-www-form-urlencoded" ||
    Number(request.headers.get("content-length")) > 8192
  )
    return new Response(null, { status: 403 });
  const token = (await request.formData()).get("cf-turnstile-response");
  if (typeof token !== "string" || !token || token.length > 2048)
    return new Response("Complete verification first", { status: 400 });
  let address: string;
  try {
    address = clientAddress(request.headers);
  } catch {
    return new Response("Provider address unavailable", { status: 503, headers });
  }
  const results = await workflow(token, address);
  return new Response(results.join("\n"), { headers });
}
