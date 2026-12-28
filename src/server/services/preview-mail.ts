export function allowRecipient(address: string) {
  if (process.env.BRAINWORKS_NETLIFY_TEST === "true") return false;
  if (process.env.VERCEL_ENV !== "preview") return true;
  const inbox = process.env.PREVIEW_TEST_INBOX?.trim().toLowerCase();
  return Boolean(inbox && address.trim().toLowerCase() === inbox);
}

export function mailSubject(subject: string) {
  return process.env.VERCEL_ENV === "preview" ? "[TEST] " + subject : subject;
}

export function receiptBody(text: string) {
  return process.env.VERCEL_ENV === "preview"
    ? "Brainworks preview test only. No money was transferred and no payment is due.\n\n" + text
    : text;
}
