// Load only in the disposable local Next.js test process with node --import.
const env = process.env;
if (
  env.VERCEL ||
  env.LOCAL_RECEIPT_FIXTURES !== "true" ||
  new URL(env.DATABASE_URL).hostname !== "127.0.0.1" ||
  env.ENABLE_STAFF_EMAIL !== "false" ||
  env.ENABLE_PAYMENT_EMAIL !== "false"
)
  throw Error(
    "Local receipt fixtures require a disposable loopback database and disabled staff/payment mail",
  );

Object.assign(env, {
  TURNSTILE_SECRET: "local-only",
  UPSTASH_REDIS_REST_URL: "https://limiter.invalid",
  UPSTASH_REDIS_REST_TOKEN: "local-only",
  ENABLE_ENROLLMENT_EMAIL: "true",
  ENABLE_PAYMENT_EMAIL: "true",
  RESEND_API_KEY: "local-only",
  EMAIL_FROM: "fixture@example.invalid",
});

const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "limiter.invalid") return Response.json({ result: 1 });
  if (url.href === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
    const body = new URLSearchParams(init?.body);
    return Response.json({ success: body.get("response") === "test", action: "enroll" });
  }
  if (url.href === "https://api.resend.com/emails") {
    const mail = JSON.parse(init.body);
    if (mail.to === "student@example.invalid" && mail.subject === "Brainworks · Payment received") {
      const key = new Headers(init.headers).get("Idempotency-Key");
      if (
        !key?.startsWith("E2/") ||
        !mail.text.includes("Amount received: PHP 451.25") ||
        !mail.text.includes("Payment date: 2025-01-01 (Asia/Manila)") ||
        !mail.text.includes("tutor details")
      )
        return new Response(null, { status: 400 });
      return Response.json({ id: "local-payment" });
    }
    if (
      !/^fixture-[a-f0-9-]+@example\.invalid$/.test(mail.to) ||
      !mail.text.includes("Algebra") ||
      !mail.text.includes("Amount due: PHP")
    )
      return new Response(null, { status: 400 });
    return Response.json({ id: "local-receipt" });
  }
  if (!["localhost", "127.0.0.1"].includes(url.hostname))
    throw Error("Unexpected external request in fixture run");
  return original(input, init);
};
