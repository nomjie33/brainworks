import { lessonHours } from "@/domain/config";
import { centerSettings } from "./center";
import { mailReady, sendMessage } from "./mail";
import { createHash } from "node:crypto";
import { allowRecipient, mailSubject, receiptBody } from "./preview-mail";
import { planSchedule } from "@/domain";
import { enrollment } from "@/schemas/enrollment";
import {
  InvalidChoice,
  saveEnrollment,
  recordReceipt,
} from "@/server/repositories/submission.repository";
const failure = (
  status: number,
  code: string,
  message: string,
  fields: Record<string, string[]> = {},
) => ({ status, body: { error: { code, message, fields } } });
export async function withinLimit(ip: string) {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (!url || !token) throw Error("Limiter unavailable");
  const site = process.env.NETLIFY === "true" ? process.env.SITE_ID : null;
  if (site !== null && !site) throw Error("Missing rate limit namespace");
  const key =
    (site ? "brainworks:" + site + ":enroll:" : "enroll:") +
    createHash("sha256").update(ip).digest("hex") +
    ":" +
    Math.floor(Date.now() / 60000);
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([
      "EVAL",
      "local n=redis.call('incr',KEYS[1]); if n==1 then redis.call('expire',KEYS[1],120) end; return n",
      1,
      key,
    ]),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw Error("Limiter unavailable");
  const { result } = await res.json();
  if (!Number.isSafeInteger(result) || result < 1) throw Error("Limiter unavailable");
  return result <= 5;
}
async function verify(token: string) {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) throw Error("Challenge unavailable");
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw Error("Challenge unavailable");
  const data = await res.json();
  return (
    data.success === true &&
    data.action === "enroll" &&
    data.hostname === "brainworks-8tm8.netlify.app"
  );
}
async function receipt(id: string, to: string, text: string) {
  let providerId = null;
  try {
    if (!mailReady() || !allowRecipient(to) || process.env.ENABLE_ENROLLMENT_EMAIL !== "true")
      throw Error("Mail unavailable");
    providerId = await sendMessage({
      to,
      key: "E1/" + id + "/" + createHash("sha256").update(to).digest("hex"),
      subject: mailSubject("Brainworks · Request received"),
      text: receiptBody(text),
    });
  } catch {
    providerId = null;
  }
  try {
    await recordReceipt(id, to, providerId);
  } catch {
    console.error("E1 receipt log unavailable");
  }
  if (!providerId) console.error("E1 delivery pending");
}
export async function submit(raw: unknown) {
  const parsed = enrollment.safeParse(raw);
  if (!parsed.success)
    return failure(
      422,
      "INVALID_FIELDS",
      "Check your details.",
      Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), [i.message]])),
    );
  const input = parsed.data;
  const now = new Date();
  const config = await centerSettings().catch(() => null);
  if (!config) return failure(503, "UNAVAILABLE", "Center hours unavailable. Please retry.");
  const plan = planSchedule(input, { now, config: lessonHours(config, input.deliveryMode) });
  if (!plan.ok)
    return failure(
      422,
      plan.issues[0].code,
      plan.issues[0].message,
      Object.fromEntries(plan.issues.flatMap((i) => i.fields.map((f) => [f, [i.message]]))),
    );
  const bot = raw as { website?: unknown; token?: unknown };
  if (
    bot.website ||
    typeof bot.token !== "string" ||
    !bot.token ||
    bot.token.length > 2048 ||
    !(await verify(bot.token))
  )
    return failure(403, "VERIFICATION_FAILED", "Please verify and retry.");
  try {
    const saved = await saveEnrollment(input);
    if (saved.created) {
      const text = [
        "Request received · " + saved.referenceCode,
        saved.programs.join(", "),
        input.purchasedHours +
          " hours · " +
          input.cadence +
          " from " +
          input.startDate +
          " · " +
          input.deliveryMode,
        "Amount due: PHP " + saved.amount,
        saved.instructions,
      ].join("\n");
      await Promise.all(saved.recipients.map((to) => receipt(saved.id, to, text)));
    }
    return { status: saved.created ? 201 : 200, body: { referenceCode: saved.referenceCode } };
  } catch (e) {
    if (e instanceof InvalidChoice && e.message === "submissionKey")
      return failure(
        409,
        "REQUEST_CHANGED",
        "Your earlier request was saved. Contact the center to change it.",
      );
    if (e instanceof InvalidChoice && e.message === "mixedRates")
      return failure(
        422,
        "MIXED_RATES",
        "Submit a separate request for each different hourly rate.",
        {
          offeringIds: ["Choose programs with the same hourly rate."],
        },
      );
    if (e instanceof InvalidChoice)
      return failure(
        422,
        "INVALID_CHOICE",
        e.message === "price"
          ? "Please contact the center to confirm rates for these programs."
          : "A selection has changed. Please review your choices.",
        { [e.message]: ["Review this selection."] },
      );
    throw e;
  }
}
