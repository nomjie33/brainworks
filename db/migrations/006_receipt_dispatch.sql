ALTER TABLE email_log ADD COLUMN claimed_until timestamptz, ADD COLUMN first_attempt_at timestamptz;
CREATE INDEX pending_receipts ON email_log(type,claimed_until) WHERE sent_at IS NULL;
