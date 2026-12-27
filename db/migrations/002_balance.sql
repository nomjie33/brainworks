-- Serialize writes before calculating the resulting balance.
CREATE FUNCTION lock_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM enrollments WHERE id=NEW.enrollment_id FOR UPDATE;
 RETURN NEW;
END $$;
CREATE TRIGGER booking_lock BEFORE INSERT OR UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION lock_booking();

CREATE FUNCTION check_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target text;
BEGIN
 IF TG_TABLE_NAME='sessions' THEN target := NEW.enrollment_id;
 ELSE target := NEW.id; END IF;
 IF EXISTS (SELECT 1 FROM balances WHERE enrollment_id=target AND available_minutes<0)
 THEN RAISE EXCEPTION 'INSUFFICIENT_HOURS' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER session_balance AFTER INSERT OR UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION check_balance();
CREATE TRIGGER purchase_balance AFTER UPDATE OF purchased_minutes ON enrollments FOR EACH ROW EXECUTE FUNCTION check_balance();
