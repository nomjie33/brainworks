import { mailReady, sendMessage } from "./mail";
import { createHash } from "node:crypto";
import { allowRecipient, mailSubject, receiptBody } from "./preview-mail";
import { claimReceipts, finishReceipt } from "@/server/repositories/payment-email.repository";
export async function dispatchPaymentReceipts(id: string) {
  if (!mailReady() || process.env.ENABLE_PAYMENT_EMAIL !== "true") return;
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
        "Payment date: " + row.date + " (" + row.zone + ")",
        "We will email your tutor details once a tutor has accepted and three days have passed since payment confirmation.",
      ].join("\n\n");
      let providerId: string | null = null;
      try {
        providerId = await sendMessage({
          to,
          key: "E2/" + id + "/" + createHash("sha256").update(to).digest("hex"),
          subject: mailSubject("Brainworks · Payment received"),
          text: receiptBody(text),
        });
      } catch {
        providerId = null;
      }
      await finishReceipt(id, to, row.attempts, providerId);
    }),
  );
}
