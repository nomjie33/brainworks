ALTER TABLE staff ADD COLUMN email_verified timestamptz;
CREATE TABLE login_tokens (
 identifier text NOT NULL, token text PRIMARY KEY, expires timestamptz NOT NULL,
 staff_id text NOT NULL REFERENCES staff ON DELETE CASCADE
);
CREATE INDEX login_expiry ON login_tokens(expires);
CREATE TABLE staff_sessions (
 digest text PRIMARY KEY, staff_id text NOT NULL REFERENCES staff ON DELETE CASCADE,
 expires timestamptz NOT NULL
);
CREATE INDEX staff_sessions_owner ON staff_sessions(staff_id);
CREATE TABLE login_limits (
 bucket text PRIMARY KEY, hits integer NOT NULL, expires timestamptz NOT NULL
);
CREATE FUNCTION revoke_staff_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM staff_sessions WHERE staff_id=NEW.id;
 DELETE FROM login_tokens WHERE staff_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER invalidate_access AFTER UPDATE OF active,email,role ON staff
 FOR EACH ROW WHEN (OLD.active IS DISTINCT FROM NEW.active OR OLD.email IS DISTINCT FROM NEW.email OR OLD.role IS DISTINCT FROM NEW.role)
 EXECUTE FUNCTION revoke_staff_access();
