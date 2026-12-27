ALTER TABLE enrollments ADD COLUMN paid_at timestamptz, ADD COLUMN payment_method text;
CREATE INDEX enrollment_submissions ON enrollments(submitted_at DESC,id);
