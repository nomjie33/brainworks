import { readCenter } from "./center";
import { getPool } from "./pool";
export async function claimReceipts(id: string) {
  const { timeZone } = await readCenter(); // Atomic leases keep overlapping dispatches from sending the same receipt.
  // Leave uncertain results older than the provider deduplication window for manual review.
  return (
    await getPool().query<{
      recipient: string;
      reference_code: string;
      payment_amount: string;
      date: string;
      zone: string;
      attempts: number;
    }>(
      `
 UPDATE email_log l SET attempts=attempts+1,claimed_until=now()+interval '2 minutes', first_attempt_at=coalesce(first_attempt_at,now())
 FROM enrollments e WHERE e.id=l.enrollment_id AND e.id=$1 AND e.payment_confirmed_at IS NOT NULL AND l.type='PAYMENT_CONFIRMED'
 AND l.sent_at IS NULL AND (claimed_until IS NULL OR claimed_until<now())
 AND (first_attempt_at IS NULL OR first_attempt_at>now()-interval '23 hours') AND attempts<5
 RETURNING l.recipient,e.reference_code,e.payment_amount,to_char(e.paid_at AT TIME ZONE $2::text,'YYYY-MM-DD') AS date,$2::text as zone,l.attempts`,
      [id, timeZone],
    )
  ).rows;
}
export async function finishReceipt(
  id: string,
  to: string,
  attempt: number,
  providerId: string | null,
) {
  await getPool().query(
    `UPDATE email_log SET claimed_until=NULL,provider_id=$4::text,sent_at=CASE WHEN $4::text IS NOT NULL THEN now() END,last_error=CASE WHEN $4::text IS NULL THEN 'DELIVERY_FAILED' END
 WHERE enrollment_id=$1 AND recipient=$2 AND attempts=$3 AND type='PAYMENT_CONFIRMED' AND sent_at IS NULL`,
    [id, to, attempt, providerId],
  );
}
