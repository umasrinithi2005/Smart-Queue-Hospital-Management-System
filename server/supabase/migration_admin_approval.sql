-- Sugam Hospital Migration: Admin Module & Doctor Approval Workflow
-- Run this ENTIRE script in order in your Supabase Dashboard -> SQL Editor.
-- SAFE & NON-DESTRUCTIVE:
--   * Never uses DELETE, TRUNCATE, or DROP TABLE on any data table.
--   * Existing doctors keep all rows, tokens, and reports untouched and start as approval_status = 'pending'.
--   * Existing patients are set to approval_status = 'approved'.

-- ============================================================
-- SECTION 1: PRE-MIGRATION SAFETY CHECK (Read-Only Counts)
-- Compare these counts with Section 11 at the bottom after running.
-- ============================================================
SELECT role, COUNT(*) AS row_count
FROM public.users
GROUP BY role
ORDER BY role;

SELECT
  (SELECT COUNT(*) FROM public.tokens) AS total_tokens,
  (SELECT COUNT(*) FROM public.reports) AS total_reports;

SELECT id, name, email, department, created_at
FROM public.users
WHERE role = 'doctor'
ORDER BY created_at ASC, name ASC;

-- ============================================================
-- SECTION 2: USERS TABLE APPROVAL FIELDS & ROLE CONSTRAINT
-- Allows roles ('patient', 'doctor', 'admin') and adds approval columns.
-- Default approval_status = 'pending' sets all existing doctors to pending automatically.
-- ============================================================
DO $$
DECLARE
  v_con RECORD;
BEGIN
  -- Drop any existing CHECK constraint on public.users(role) so 'admin' can be allowed
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\yrole\y'
  LOOP
    EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.users
  ADD CONSTRAINT users_role_check CHECK (role IN ('patient', 'doctor', 'admin'));

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_by UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT NULL;

ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_approval_status_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

-- If the 18-department constraint exists, update it so admin rows (empty department) are allowed
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND conname = 'chk_users_department_valid'
  ) THEN
    ALTER TABLE public.users DROP CONSTRAINT chk_users_department_valid;
    ALTER TABLE public.users
      ADD CONSTRAINT chk_users_department_valid CHECK (
        (role <> 'doctor' AND department = '')
        OR department IN (
          'ENT', 'Paediatrics', 'Orthopaedics', 'Neurology',
          'Dentistry', 'Nephrology', 'Rheumatology', 'General Medicine',
          'Robotic Surgery', 'Psychiatry', 'Dermatology', 'Plastic Surgery',
          'Obstetrics & Gynaecology', 'Neuro Surgery', 'Surgical Oncology',
          'Diabetology', 'Cardiology', 'Family Medicine'
        )
      ) NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_role_approval_dept
  ON public.users (role, approval_status, is_available, department);

-- Ensure all non-doctor accounts (patients & any existing admin) are approved
UPDATE public.users
SET approval_status = 'approved'
WHERE role <> 'doctor'
  AND approval_status IS DISTINCT FROM 'approved';

-- ============================================================
-- SECTION 3: ADMIN HELPER FUNCTION is_admin()
-- Returns true only when the caller's auth.uid() row has role = 'admin' and approval_status = 'approved'.
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = auth.uid()
      AND role = 'admin'
      AND approval_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- ============================================================
-- SECTION 4: SECURITY TRIGGERS ON public.users
-- 1) BEFORE INSERT: Clients can only register 'patient' (approved) or 'doctor' (pending).
--    Nobody can ever self-register as 'admin' or pre-approved doctor.
-- 2) BEFORE UPDATE: Only admins (or SQL Editor / service_role) can change role or approval fields.
--    Normal profile edits (name, phone, department, timings, is_available) remain allowed.
-- ============================================================
CREATE OR REPLACE FUNCTION public.enforce_users_insert_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM 'doctor' THEN
    NEW.role := 'patient';
    NEW.approval_status := 'approved';
  ELSE
    NEW.role := 'doctor';
    NEW.approval_status := 'pending';
  END IF;

  NEW.reviewed_by := NULL;
  NEW.reviewed_at := NULL;
  NEW.rejection_reason := NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_insert_security ON public.users;
CREATE TRIGGER trg_users_insert_security
  BEFORE INSERT ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_users_insert_security();

CREATE OR REPLACE FUNCTION public.enforce_users_update_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_privileged BOOLEAN;
BEGIN
  -- SQL Editor / DB owner (no JWT claim) or server service_role, or verified admin JWT
  v_is_privileged :=
    current_user IN ('postgres', 'supabase_admin')
    OR auth.uid() IS NULL
    OR v_jwt_role = 'service_role'
    OR public.is_admin();

  IF NOT v_is_privileged THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
      RAISE EXCEPTION 'Only administrators can change role or approval status'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_update_security ON public.users;
CREATE TRIGGER trg_users_update_security
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_users_update_security();

-- ============================================================
-- SECTION 5: ROW LEVEL SECURITY & COLUMN GRANTS
-- - Patients see only approved doctors (public fields only).
-- - Doctors always see/update their own row, but pending/rejected doctors cannot read tokens or write reports.
-- - Admins can inspect users and update doctor approval fields, but cannot read reports or tokens PII.
-- ============================================================
REVOKE ALL ON TABLE public.users FROM anon, authenticated;

GRANT SELECT (
  id,
  role,
  name,
  department,
  qualification,
  available_timings,
  is_available,
  leave_note,
  approval_status,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  created_at,
  updated_at
) ON public.users TO authenticated;

GRANT UPDATE (
  name,
  phone,
  age,
  gender,
  address,
  department,
  qualification,
  available_timings,
  is_available,
  leave_note,
  approval_status,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  updated_at
) ON public.users TO authenticated;

DROP POLICY IF EXISTS "users_select_doctors_public_or_own" ON public.users;
DROP POLICY IF EXISTS "users_select_approved_doctors_own_or_admin" ON public.users;
CREATE POLICY "users_select_approved_doctors_own_or_admin"
  ON public.users
  FOR SELECT
  TO authenticated
  USING (
    (role = 'doctor' AND approval_status = 'approved')
    OR id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "users_doctor_update_own_availability" ON public.users;
DROP POLICY IF EXISTS "users_update_own_profile" ON public.users;
CREATE POLICY "users_update_own_profile"
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "users_admin_update_doctor_approval" ON public.users;
CREATE POLICY "users_admin_update_doctor_approval"
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (public.is_admin() AND role = 'doctor')
  WITH CHECK (public.is_admin() AND role = 'doctor');

-- Tokens RLS: keep existing tokens safe; only approved doctors can read/update their assigned tokens
DROP POLICY IF EXISTS "tokens_select_own" ON public.tokens;
CREATE POLICY "tokens_select_own"
  ON public.tokens
  FOR SELECT
  TO authenticated
  USING (
    patient_id = auth.uid()
    OR (
      doctor_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = auth.uid()
          AND u.role = 'doctor'
          AND u.approval_status = 'approved'
      )
    )
  );

DROP POLICY IF EXISTS "tokens_update_own" ON public.tokens;
CREATE POLICY "tokens_update_own"
  ON public.tokens
  FOR UPDATE
  TO authenticated
  USING (
    patient_id = auth.uid()
    OR (
      doctor_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = auth.uid()
          AND u.role = 'doctor'
          AND u.approval_status = 'approved'
      )
    )
  )
  WITH CHECK (
    patient_id = auth.uid()
    OR (
      doctor_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = auth.uid()
          AND u.role = 'doctor'
          AND u.approval_status = 'approved'
      )
    )
  );

-- Reports RLS: admin has NO access to reports; pending/rejected doctors cannot read/write reports
DROP POLICY IF EXISTS "reports_select_own" ON public.reports;
CREATE POLICY "reports_select_own"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (
    patient_id = auth.uid()
    OR (
      doctor_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = auth.uid()
          AND u.role = 'doctor'
          AND u.approval_status = 'approved'
      )
    )
  );

DROP POLICY IF EXISTS "reports_insert_doctor" ON public.reports;
CREATE POLICY "reports_insert_doctor"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    doctor_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role = 'doctor'
        AND u.approval_status = 'approved'
    )
  );

-- ============================================================
-- SECTION 6: BOOKING & RESCHEDULE RPCs (BLOCK UNAPPROVED DOCTORS)
-- Existing tokens remain intact; only NEW bookings and reschedules reject unapproved doctors.
-- ============================================================
CREATE OR REPLACE FUNCTION public.book_doctor_token(
  p_patient_id UUID,
  p_doctor_id UUID,
  p_department TEXT,
  p_appointment_date DATE
)
RETURNS public.tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_token INTEGER;
  v_created public.tokens;
  v_doc RECORD;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_patient_id THEN
    RAISE EXCEPTION 'You can only book tokens for yourself'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, role, is_available, approval_status, available_timings
  INTO v_doc
  FROM public.users
  WHERE id = p_doctor_id AND role = 'doctor';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doctor not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_doc.approval_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'This doctor is not approved for appointments'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_doc.is_available IS FALSE THEN
    RAISE EXCEPTION 'This doctor is currently on leave and is not accepting new bookings'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_doctor_working_on_date(v_doc.available_timings, p_appointment_date) THEN
    RAISE EXCEPTION 'Doctor is not available on the selected appointment date'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(p_doctor_id::text || ':' || p_appointment_date::text)
  );

  IF EXISTS (
    SELECT 1
    FROM public.tokens
    WHERE patient_id = p_patient_id
      AND doctor_id = p_doctor_id
      AND appointment_date = p_appointment_date
      AND status IN ('Waiting', 'In Progress')
  ) THEN
    RAISE EXCEPTION 'You already have an active token with this doctor for this date'
      USING ERRCODE = '23505', CONSTRAINT = 'uq_patient_doctor_active_appointment_date';
  END IF;

  SELECT COALESCE(MAX(token_number), 0) + 1
  INTO v_next_token
  FROM public.tokens
  WHERE doctor_id = p_doctor_id
    AND appointment_date = p_appointment_date;

  INSERT INTO public.tokens (
    patient_id,
    doctor_id,
    department,
    appointment_date,
    date,
    token_number,
    status
  )
  VALUES (
    p_patient_id,
    p_doctor_id,
    p_department,
    p_appointment_date,
    p_appointment_date::text,
    v_next_token,
    'Waiting'
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.book_doctor_token(UUID, UUID, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_doctor_token(UUID, UUID, TEXT, DATE) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reschedule_token(
  p_token_id UUID,
  p_new_date DATE,
  p_client_today DATE DEFAULT CURRENT_DATE
)
RETURNS public.tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token public.tokens;
  v_doc RECORD;
  v_effective_today DATE;
  v_current_date DATE;
  v_next_token INTEGER;
  v_updated public.tokens;
BEGIN
  SELECT *
  INTO v_token
  FROM public.tokens
  WHERE id = p_token_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Token not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> v_token.patient_id THEN
    RAISE EXCEPTION 'You can only reschedule your own tokens'
      USING ERRCODE = '42501';
  END IF;

  IF v_token.status <> 'Waiting' THEN
    RAISE EXCEPTION 'Only Waiting or Upcoming tokens can be rescheduled (current status: %)', v_token.status
      USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(v_token.reschedule_count, 0) >= 2 THEN
    RAISE EXCEPTION 'Reschedule limit reached: each token can only be rescheduled up to 2 times'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_client_today IS NOT NULL AND ABS(p_client_today - CURRENT_DATE) <= 1 THEN
    v_effective_today := p_client_today;
  ELSE
    v_effective_today := CURRENT_DATE;
  END IF;

  IF p_new_date < v_effective_today THEN
    RAISE EXCEPTION 'Cannot reschedule a token to a past date'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_new_date > (v_effective_today + 7) THEN
    RAISE EXCEPTION 'Rescheduling is allowed only within today and the next 7 days'
      USING ERRCODE = 'P0001';
  END IF;

  v_current_date := COALESCE(v_token.appointment_date, CURRENT_DATE);
  IF p_new_date = v_current_date THEN
    RAISE EXCEPTION 'Please select a different date from your current appointment date'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT id, role, is_available, approval_status, available_timings
  INTO v_doc
  FROM public.users
  WHERE id = v_token.doctor_id AND role = 'doctor';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doctor not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_doc.approval_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Doctor is currently unavailable and cannot accept rescheduled appointments'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_doc.is_available IS FALSE THEN
    RAISE EXCEPTION 'Doctor is currently on leave and cannot accept rescheduled appointments'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_doctor_working_on_date(v_doc.available_timings, p_new_date) THEN
    RAISE EXCEPTION 'Doctor is not available on the selected weekday'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_token.doctor_id::text || ':' || p_new_date::text)
  );

  IF EXISTS (
    SELECT 1
    FROM public.tokens
    WHERE patient_id = v_token.patient_id
      AND doctor_id = v_token.doctor_id
      AND appointment_date = p_new_date
      AND status IN ('Waiting', 'In Progress')
      AND id <> v_token.id
  ) THEN
    RAISE EXCEPTION 'You already have an active token with this doctor on the selected date'
      USING ERRCODE = '23505', CONSTRAINT = 'uq_patient_doctor_active_appointment_date';
  END IF;

  SELECT COALESCE(MAX(token_number), 0) + 1
  INTO v_next_token
  FROM public.tokens
  WHERE doctor_id = v_token.doctor_id
    AND appointment_date = p_new_date;

  UPDATE public.tokens
  SET
    rescheduled_from_date = v_current_date,
    reschedule_count = COALESCE(v_token.reschedule_count, 0) + 1,
    appointment_date = p_new_date,
    date = p_new_date::text,
    token_number = v_next_token,
    updated_at = NOW()
  WHERE id = v_token.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reschedule_token(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reschedule_token(UUID, DATE, DATE) TO authenticated, service_role;

-- ============================================================
-- SECTION 7: ADMIN AGGREGATE STATS RPC (Counts Only, Zero Patient PII / Reports)
-- Raises an error unless public.is_admin() is true.
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_stats(p_today DATE DEFAULT CURRENT_DATE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE;
  v_total_patients INTEGER;
  v_total_doctors INTEGER;
  v_approved_doctors INTEGER;
  v_pending_doctors INTEGER;
  v_rejected_doctors INTEGER;
  v_tokens_today INTEGER;
  v_by_status JSONB;
  v_by_department JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: admin privileges required'
      USING ERRCODE = '42501';
  END IF;

  IF p_today IS NOT NULL AND ABS(p_today - CURRENT_DATE) <= 1 THEN
    v_today := p_today;
  ELSE
    v_today := CURRENT_DATE;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_total_patients
  FROM public.users
  WHERE role = 'patient';

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE approval_status = 'approved')::INTEGER,
    COUNT(*) FILTER (WHERE approval_status = 'pending')::INTEGER,
    COUNT(*) FILTER (WHERE approval_status = 'rejected')::INTEGER
  INTO v_total_doctors, v_approved_doctors, v_pending_doctors, v_rejected_doctors
  FROM public.users
  WHERE role = 'doctor';

  SELECT COUNT(*)::INTEGER INTO v_tokens_today
  FROM public.tokens
  WHERE appointment_date = v_today;

  SELECT jsonb_build_object(
    'Waiting', COALESCE(COUNT(*) FILTER (WHERE status = 'Waiting'), 0),
    'In Progress', COALESCE(COUNT(*) FILTER (WHERE status = 'In Progress'), 0),
    'Completed', COALESCE(COUNT(*) FILTER (WHERE status = 'Completed'), 0),
    'Cancelled', COALESCE(COUNT(*) FILTER (WHERE status = 'Cancelled'), 0)
  )
  INTO v_by_status
  FROM public.tokens
  WHERE appointment_date = v_today;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('department', dept_row.department, 'count', dept_row.cnt)
      ORDER BY dept_row.cnt DESC, dept_row.department ASC
    ),
    '[]'::jsonb
  )
  INTO v_by_department
  FROM (
    SELECT department, COUNT(*)::INTEGER AS cnt
    FROM public.tokens
    WHERE appointment_date = v_today
    GROUP BY department
  ) AS dept_row;

  RETURN jsonb_build_object(
    'today', v_today,
    'totalPatients', v_total_patients,
    'totalDoctors', v_total_doctors,
    'approvedDoctors', v_approved_doctors,
    'pendingDoctors', v_pending_doctors,
    'rejectedDoctors', v_rejected_doctors,
    'tokensToday', v_tokens_today,
    'tokensTodayByStatus', v_by_status,
    'tokensTodayByDepartment', v_by_department
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_stats(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_stats(DATE) TO authenticated, service_role;

-- ============================================================
-- SECTION 8: REALTIME PUBLICATION ON public.users (for live doctor approval & admin notifications)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'users'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
  END IF;
EXCEPTION
  WHEN undefined_object THEN
    NULL;
END $$;

-- ============================================================
-- SECTION 9: CREATE YOUR FIRST ADMIN (RUN ONCE MANUALLY AFTER REGISTERING)
-- 1. Register a normal account with your admin email through the app.
-- 2. Replace PUT_ADMIN_EMAIL_HERE below and run ONLY that line in Supabase SQL Editor:
-- ============================================================
-- UPDATE public.users SET role = 'admin', approval_status = 'approved' WHERE email = 'PUT_ADMIN_EMAIL_HERE';

-- ============================================================
-- SECTION 10: EMERGENCY ROLLBACK LINE (COMMENTED OUT)
-- Uncomment and run ONLY in an emergency if you need to approve all existing doctors at once:
-- ============================================================
-- UPDATE public.users SET approval_status = 'approved' WHERE role = 'doctor';

-- ============================================================
-- SECTION 11: POST-MIGRATION SAFETY CHECK (Read-Only Verification Counts)
-- Confirm these match Section 1 (0 rows lost, existing doctors now 'pending', patients 'approved').
-- ============================================================
SELECT role, approval_status, COUNT(*) AS row_count
FROM public.users
GROUP BY role, approval_status
ORDER BY role, approval_status;

SELECT
  (SELECT COUNT(*) FROM public.tokens) AS total_tokens,
  (SELECT COUNT(*) FROM public.reports) AS total_reports;

NOTIFY pgrst, 'reload schema';
