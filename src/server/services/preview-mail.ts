export function testDelivery() {
  return (
    process.env.VERCEL_ENV === "preview" ||
    (process.env.NETLIFY === "true" &&
      (process.env.CONTEXT !== "production" || process.env.NETLIFY_LIVE_MAIL !== "true"))
  );
}
export function allowRecipient(address: string) {
  if (process.env.BRAINWORKS_NETLIFY_TEST === "true") return false;
  if (!testDelivery()) return true;
  const inbox = process.env.PREVIEW_TEST_INBOX?.trim().toLowerCase();
  return Boolean(inbox && address.trim().toLowerCase() === inbox);
}

export function mailSubject(subject: string) {
  return testDelivery() ? "[TEST] " + subject : subject;
}

export function receiptBody(text: string) {
  return testDelivery()
    ? "Brainworks preview test only. No money was transferred and no payment is due.\n\n" + text
    : text;
}
