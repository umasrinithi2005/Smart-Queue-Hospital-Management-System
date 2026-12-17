-- SmartQueue Migration: Prescription PDF, Doctor Availability Toggle (On Leave), Token Reschedule & Doctor Search
-- Run this ENTIRE script in order in your Supabase Dashboard -> SQL Editor.
-- Safe and non-destructive: uses ADD COLUMN IF NOT EXISTS and CREATE OR REPLACE FUNCTION (no existing data is deleted).

-- ============================================================
-- 1. Doctor Availability Columns & Permissions (public.users)
-- ============================================================
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS leave_note TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_users_doctor_availability
  ON public.users (role, is_available, department);

-- Refresh column-scoped authenticated SELECT/UPDATE grants (keep phone/email/password private)
GRANT SELECT (
  id,
  role,
  name,
  department,
  qualification,
  available_timings,
  is_available,
  leave_note,
  created_at,
  updated_at
) ON public.users TO authenticated;

GRANT UPDATE (is_available, leave_note, updated_at) ON public.users TO authenticated;

DROP POLICY IF EXISTS "users_select_doctors_public_or_own" ON public.users;
CREATE POLICY "users_select_doctors_public_or_own"
  ON public.users
  FOR SELECT
  TO authenticated
  USING (role = 'doctor' OR id = auth.uid());

DROP POLICY IF EXISTS "users_doctor_update_own_availability" ON public.users;
CREATE POLICY "users_doctor_update_own_availability"
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND role = 'doctor')
  WITH CHECK (id = auth.uid() AND role = 'doctor');

-- ============================================================
-- 2. Token Reschedule Columns (public.tokens) & Reports RLS Check
-- ============================================================
ALTER TABLE public.tokens
  ADD COLUMN IF NOT EXISTS rescheduled_from_date DATE NULL,
  ADD COLUMN IF NOT EXISTS reschedule_count INTEGER NOT NULL DEFAULT 0 CHECK (reschedule_count >= 0);

-- Re-assert Reports RLS so patients can read only their own reports
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_select_own" ON public.reports;
CREATE POLICY "reports_select_own"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (patient_id = auth.uid() OR doctor_id = auth.uid());

-- ============================================================
-- 3. Weekday Schedule Helper Function
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_doctor_working_on_date(
  p_available_timings TEXT,
  p_date DATE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_raw TEXT := LOWER(COALESCE(p_available_timings, ''));
  v_dow INTEGER := EXTRACT(DOW FROM p_date)::INTEGER; -- 0=Sun..6=Sat
  v_allowed BOOLEAN[] := ARRAY[false, false, false, false, false, false, false];
  v_has_rule BOOLEAN := false;
  v_match TEXT[];
  v_start_idx INTEGER;
  v_end_idx INTEGER;
  v_curr INTEGER;
  v_token_map JSONB := '{
    "sun":0, "sunday":0,
    "mon":1, "monday":1,
    "tue":2, "tues":2, "tuesday":2,
    "wed":3, "weds":3, "wednesday":3,
    "thu":4, "thur":4, "thurs":4, "thursday":4,
    "fri":5, "friday":5,
    "sat":6, "saturday":6
  }'::jsonb;
BEGIN
  IF BTRIM(v_raw) = '' THEN
    RETURN true;
  END IF;

  IF v_raw ~ '\m(daily|every\s*day|all\s*days|7\s*days)\M' THEN
    RETURN true;
  END IF;

  IF v_raw ~ '\mweekdays?\M' THEN
    v_has_rule := true;
    FOR i IN 2..6 LOOP
      v_allowed[i] := true;
    END LOOP;
  END IF;

  IF v_raw ~ '\mweekends?\M' THEN
    v_has_rule := true;
    v_allowed[1] := true;
    v_allowed[7] := true;
  END IF;

  FOR v_match IN
    SELECT regexp_matches(
      v_raw,
      '\m(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:-|–|—|\mto\M)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\M',
      'gi'
    )
  LOOP
    v_start_idx := (v_token_map ->> LOWER(v_match[1]))::INTEGER;
    v_end_idx := (v_token_map ->> LOWER(v_match[2]))::INTEGER;
    IF v_start_idx IS NOT NULL AND v_end_idx IS NOT NULL THEN
      v_has_rule := true;
      v_curr := v_start_idx;
      FOR g IN 0..6 LOOP
        v_allowed[v_curr + 1] := true;
        EXIT WHEN v_curr = v_end_idx;
        v_curr := (v_curr + 1) % 7;
      END LOOP;
    END IF;
  END LOOP;

  IF v_raw ~ '\msun(?:day)?\M' THEN v_has_rule := true; v_allowed[1] := true; END IF;
  IF v_raw ~ '\mmon(?:day)?\M' THEN v_has_rule := true; v_allowed[2] := true; END IF;
  IF v_raw ~ '\mtue(?:s|sday)?\M' THEN v_has_rule := true; v_allowed[3] := true; END IF;
  IF v_raw ~ '\mwed(?:s|nesday)?\M' THEN v_has_rule := true; v_allowed[4] := true; END IF;
  IF v_raw ~ '\mthu(?:r|rs|rsday)?\M' THEN v_has_rule := true; v_allowed[5] := true; END IF;
  IF v_raw ~ '\mfri(?:day)?\M' THEN v_has_rule := true; v_allowed[6] := true; END IF;
  IF v_raw ~ '\msat(?:urday)?\M' THEN v_has_rule := true; v_allowed[7] := true; END IF;

  IF NOT v_has_rule THEN
    RETURN true;
  END IF;

  RETURN v_allowed[v_dow + 1];
END;
$$;

-- ============================================================
-- 4. Update Atomic Booking RPC to Block Doctors on Leave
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

  SELECT id, role, is_available, available_timings
  INTO v_doc
  FROM public.users
  WHERE id = p_doctor_id AND role = 'doctor';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doctor not found'
      USING ERRCODE = 'P0002';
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

-- ============================================================
-- 5. Atomic Token Reschedule RPC (Max 2 Reschedules Per Token)
-- ============================================================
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

  -- Allow +/- 1 day tolerance for client timezone near UTC midnight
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

  SELECT id, role, is_available, available_timings
  INTO v_doc
  FROM public.users
  WHERE id = v_token.doctor_id AND role = 'doctor';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doctor not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_doc.is_available IS FALSE THEN
    RAISE EXCEPTION 'Doctor is currently on leave and cannot accept rescheduled appointments'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_doctor_working_on_date(v_doc.available_timings, p_new_date) THEN
    RAISE EXCEPTION 'Doctor is not available on the selected weekday'
      USING ERRCODE = 'P0001';
  END IF;

  -- Serialize token numbering on the target (doctor, new_date)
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

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
