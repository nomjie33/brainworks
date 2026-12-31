import { allowRecipient } from "./preview-mail";

type Message = { to: string; subject: string; text: string; key?: string };
const gmail = "brainworks.system@gmail.com";
export function mailReady() {
  if (process.env.MAIL_PROVIDER === "gmail-stage") return false;
  const {
    MAIL_PROVIDER,
    VERCEL_ENV,
    GMAIL_APP_PASSWORD,
    PREVIEW_TEST_INBOX,
    RESEND_API_KEY,
    EMAIL_FROM,
  } = process.env;
  if (MAIL_PROVIDER === "gmail-pilot") {
    return (
      VERCEL_ENV === "preview" &&
      Boolean(GMAIL_APP_PASSWORD?.trim()) &&
      /^[a-z0-9._+-]+@gmail\.com$/i.test(PREVIEW_TEST_INBOX?.trim() ?? "")
    );
  }
  return (!MAIL_PROVIDER || MAIL_PROVIDER === "resend") && Boolean(RESEND_API_KEY && EMAIL_FROM);
}
export async function sendMessage({ to, subject, text, key }: Message): Promise<string | null> {
  if (process.env.MAIL_PROVIDER === "gmail-stage") return null;
  if (!mailReady() || !allowRecipient(to)) return null;
  if (process.env.MAIL_PROVIDER === "gmail-pilot") {
    // Keep the SMTP transport independent of Auth.js's unused optional v8 peer.
    const { createTransport } = await import("brainworks-smtp");
    const transport = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: gmail, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s/g, "") },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const result = await transport.sendMail({
      from: { name: "Brainworks", address: gmail },
      to: to.trim(),
      subject,
      text,
    });
    return result.accepted.length === 1 ? result.messageId : null;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;
  const { id } = await res.json();
  return typeof id === "string" && id ? id : null;
}
