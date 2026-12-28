import { createHash } from "node:crypto";
import { allowRecipient, mailSubject, receiptBody } from "./preview-mail";
import { claimReceipts, finishReceipt } from "@/server/repositories/payment-email.repository";
export async function dispatchPaymentReceipts(id: string) {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = process.env;
  if (!key || !from || process.env.ENABLE_PAYMENT_EMAIL !== "true") return;
  const pending = await claimReceipts(id);
  await Promise.all(
    pending.map(async (row) => {
      const to = row.recipient;
      if (!allowRecipient(to)) {
        await finishReceipt(id, to, row.attempts, null);
        return;
      }
      const text = [
        "Payment received",
        "Reference " + row.reference_code,
        "Amount received: PHP " + row.payment_amount,
        "Payment date: " + row.date + " (Manila)",
        "We will email your tutor details once a tutor has accepted and three days have passed since payment confirmation.",
      ].join("\n\n");
      let providerId: string | null = null;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + key,
            "Idempotency-Key": "E2/" + id + "/" + createHash("sha256").update(to).digest("hex"),
          },
          body: JSON.stringify({
            from,
            to,
            subject: mailSubject("Brainworks · Payment received"),
            text: receiptBody(text),
          }),
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.id === "string" && data.id) providerId = data.id;
        }
      } catch {
        providerId = null;
      }
      await finishReceipt(id, to, row.attempts, providerId);
    }),
  );
}
