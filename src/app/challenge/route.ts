const host = "brainworks-qc-stage.netlify.app";
const headers = { "Cache-Control": "private, no-store" };
export function GET() {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!key || !/^0x[\w-]{22}$/.test(key)) return new Response(null, { status: 503 });
  return new Response(
    `<!doctype html><html lang="en"><meta name="referrer" content="same-origin"><title>Private Brainworks check</title>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
    <main style="font:18px system-ui;margin:10vh auto;max-width:36rem">
    <h1>Private challenge test</h1><p>This test creates no enrollment.</p>
    <form method="post"><div class="cf-turnstile" data-action="stage_check" data-sitekey="${key}"></div>
    <button type="submit">Verify challenge</button></form></main></html>`,
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function POST(request: Request) {
  const secret = process.env.TURNSTILE_SECRET;
  const failed = (step: string) =>
    new Response("Challenge not verified at " + step, { status: 403, headers });
  if (request.headers.get("origin") !== "https://" + host) return failed("origin");
  if (
    !secret ||
    secret === "disabled" ||
    request.headers.get("content-type") !== "application/x-www-form-urlencoded" ||
    Number(request.headers.get("content-length")) > 8192
  )
    return failed("request");
  try {
    const token = (await request.formData()).get("cf-turnstile-response");
    if (typeof token !== "string" || !token || token.length > 2048) return failed("form");
    const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({ secret, response: token }),
    });
    if (!result.ok) return failed("provider");
    const data = await result.json();
    if (data.success !== true || data.hostname !== host || data.action !== "stage_check")
      return failed("provider response");
    return new Response("Challenge verified for private staging. No enrollment created.", {
      headers,
    });
  } catch {
    return failed("connection");
  }
}
