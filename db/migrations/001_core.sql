CREATE TABLE staff (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 email text NOT NULL, name text NOT NULL, phone text, facebook_url text,
 share_contact boolean NOT NULL DEFAULT false,
 role text NOT NULL CHECK (role IN ('ADMIN','TUTOR')),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX staff_email ON staff(lower(email));

CREATE TABLE categories (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, name text UNIQUE NOT NULL,
 sort_order integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true
);
CREATE TABLE offerings (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 category_id text NOT NULL REFERENCES categories, name text NOT NULL,
 hourly_rate numeric(10,2) CHECK (hourly_rate >= 0), active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0, UNIQUE(category_id,name)
);
CREATE TABLE branches (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, name text NOT NULL,
 address text NOT NULL, capacity integer NOT NULL CHECK (capacity > 0), active boolean NOT NULL DEFAULT true
);
CREATE TABLE students (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, first_name text NOT NULL, last_name text NOT NULL,
 email text NOT NULL, phone text NOT NULL, grade_level text NOT NULL, school text,
 is_minor boolean NOT NULL, guardian_name text, guardian_relation text, guardian_email text, guardian_phone text,
 consent_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (NOT is_minor OR (coalesce(trim(guardian_name),'') <> '' AND coalesce(trim(guardian_relation),'') <> ''
 AND coalesce(trim(guardian_email),'') <> '' AND coalesce(trim(guardian_phone),'') <> ''))
);
CREATE INDEX student_email ON students(lower(email));
CREATE TABLE enrollments (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, reference_code text UNIQUE NOT NULL,
 student_id text NOT NULL REFERENCES students, submission_key text UNIQUE,
 delivery_mode text NOT NULL CHECK (delivery_mode IN ('ONLINE','IN_PERSON')),
 branch_id text REFERENCES branches, CHECK ((delivery_mode='IN_PERSON') = (branch_id IS NOT NULL)),
 hourly_rate numeric(10,2) CHECK (hourly_rate >= 0), amount_due numeric(12,2) CHECK (amount_due >= 0),
 notes text, purchased_minutes integer NOT NULL CHECK (purchased_minutes > 0 AND purchased_minutes % 30=0),
 cadence text NOT NULL CHECK (cadence IN ('WEEKLY','BIWEEKLY')), start_date date NOT NULL,
 preferred_tutor_id text REFERENCES staff, tutor_id text REFERENCES staff,
 status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','PAYMENT_CONFIRMED','ASSIGNED','COMPLETED','CANCELLED')),
 submitted_at timestamptz NOT NULL DEFAULT now(), payment_confirmed_at timestamptz,
 payment_confirmed_by_id text REFERENCES staff, payment_amount numeric(12,2) CHECK (payment_amount >= 0),
 payment_reference text, assigned_at timestamptz, tutor_email_sent_at timestamptz, admin_alert_sent_at timestamptz,
 CHECK (status <> 'ASSIGNED' OR (tutor_id IS NOT NULL AND assigned_at IS NOT NULL)),
 CHECK (status NOT IN ('SUBMITTED','PAYMENT_CONFIRMED') OR tutor_id IS NULL)
);
CREATE INDEX enrollment_pool ON enrollments(status,preferred_tutor_id);
CREATE INDEX enrollment_owner ON enrollments(tutor_id,status);
CREATE TABLE enrollment_offerings (
 enrollment_id text REFERENCES enrollments ON DELETE CASCADE, offering_id text REFERENCES offerings,
 PRIMARY KEY(enrollment_id,offering_id)
);
CREATE TABLE slots (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, enrollment_id text NOT NULL REFERENCES enrollments ON DELETE CASCADE,
 -- NULL marks the original request. Each effective date identifies a recurring schedule revision.
 effective_from date, day_of_week smallint NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
 start_minute smallint NOT NULL CHECK(start_minute >= 0 AND start_minute % 30=0),
 end_minute smallint NOT NULL CHECK(end_minute <= 1440 AND end_minute % 30=0),
 CHECK(end_minute-start_minute BETWEEN 30 AND 240),
 UNIQUE NULLS NOT DISTINCT(enrollment_id,effective_from,day_of_week,start_minute)
);
CREATE TABLE sessions (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 enrollment_id text NOT NULL REFERENCES enrollments, tutor_id text NOT NULL REFERENCES staff,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, lesson text NOT NULL,
 delivery_mode text NOT NULL CHECK (delivery_mode IN ('ONLINE','IN_PERSON')),
 branch_id text REFERENCES branches, CHECK ((delivery_mode='IN_PERSON') = (branch_id IS NOT NULL)),
 source text NOT NULL CHECK (source IN ('GENERATED','MAKEUP','ADDITIONAL')),
 created_by_id text REFERENCES staff, created_at timestamptz NOT NULL DEFAULT now(),
 cancelled_at timestamptz, cancelled_by_id text REFERENCES staff, cancel_reason text,
 charged_minutes integer NOT NULL DEFAULT 0,
 CHECK (ends_at > starts_at AND extract(epoch FROM ends_at-starts_at) % 1800=0),
 CHECK (charged_minutes >= 0 AND charged_minutes % 30=0 AND charged_minutes*60 <= extract(epoch FROM ends_at-starts_at)),
 CHECK (cancelled_at IS NOT NULL OR (cancelled_by_id IS NULL AND cancel_reason IS NULL AND charged_minutes=0))
);
CREATE UNIQUE INDEX session_booking ON sessions(enrollment_id,starts_at) WHERE cancelled_at IS NULL;
CREATE INDEX session_ledger ON sessions(enrollment_id);
CREATE INDEX tutor_calendar ON sessions(tutor_id,starts_at);
CREATE INDEX branch_calendar ON sessions(branch_id,starts_at,ends_at) WHERE cancelled_at IS NULL;
-- Preserve historical tutors when an enrollment is released and reassigned.
CREATE FUNCTION check_session_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM enrollments WHERE id=NEW.enrollment_id AND tutor_id=NEW.tutor_id FOR UPDATE)
 THEN RAISE EXCEPTION 'Session owner mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER session_owner BEFORE INSERT OR UPDATE OF enrollment_id,tutor_id ON sessions
 FOR EACH ROW EXECUTE FUNCTION check_session_owner();
CREATE VIEW balances AS
 SELECT e.id AS enrollment_id, e.purchased_minutes - coalesce(sum(
 CASE WHEN s.cancelled_at IS NULL THEN extract(epoch FROM s.ends_at-s.starts_at)::integer/60
 ELSE s.charged_minutes END),0)::integer AS available_minutes
 FROM enrollments e LEFT JOIN sessions s ON s.enrollment_id=e.id GROUP BY e.id;
CREATE TABLE release_requests (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, enrollment_id text NOT NULL REFERENCES enrollments,
 tutor_id text NOT NULL REFERENCES staff, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','DECLINED')),
 decided_at timestamptz, decided_by_id text REFERENCES staff
);
CREATE UNIQUE INDEX pending_release ON release_requests(enrollment_id) WHERE status='PENDING';
CREATE TABLE email_log (
 enrollment_id text REFERENCES enrollments, type text CHECK(type IN ('ENROLLMENT_RECEIVED','PAYMENT_CONFIRMED','TUTOR_ASSIGNED','ADMIN_UNASSIGNED_ALERT')),
 recipient text NOT NULL, sent_at timestamptz, attempts integer NOT NULL DEFAULT 0, last_error text, provider_id text,
 PRIMARY KEY(enrollment_id,type,recipient)
);
CREATE TABLE audit_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id text REFERENCES staff,
 action text NOT NULL, entity text NOT NULL, entity_id text NOT NULL, before_data jsonb, after_data jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_history ON audit_log(entity,entity_id,created_at);
CREATE TABLE settings (key text PRIMARY KEY,value jsonb NOT NULL);
