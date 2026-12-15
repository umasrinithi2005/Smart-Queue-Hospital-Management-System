-- SmartQueue Migration: AI Booking Assistant RLS RPC Helpers
-- Run these statements in order in your Supabase Dashboard -> SQL Editor.
-- Safe and non-destructive: keeps existing rows, appointment_date, and constraints intact.

-- ============================================================
-- 1. Grant authenticated patients permission to call book_doctor_token for themselves only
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
BEGIN
  -- Enforce caller identity when executed under patient RLS session
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_patient_id THEN
    RAISE EXCEPTION 'You can only book tokens for yourself'
      USING ERRCODE = '42501';
  END IF;

  -- Serialize bookings per (doctor, appointment_date) inside this transaction
  PERFORM pg_advisory_xact_lock(
    hashtext(p_doctor_id::text || ':' || p_appointment_date::text)
  );

  -- Block duplicate active bookings for the same patient, doctor, and appointment_date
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

  -- Assign next sequential token number starting from 1 for this doctor and date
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
-- 2. Aggregate-only daily booked counts per doctor (zero patient PII)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_doctor_booked_counts(
  p_doctor_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TABLE (appointment_date DATE, booked_count INTEGER)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.appointment_date,
    COUNT(*)::INTEGER AS booked_count
  FROM public.tokens t
  WHERE t.doctor_id = p_doctor_id
    AND t.appointment_date BETWEEN p_start_date AND p_end_date
    AND t.status <> 'Cancelled'
  GROUP BY t.appointment_date
  ORDER BY t.appointment_date;
$$;

REVOKE ALL ON FUNCTION public.get_doctor_booked_counts(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_doctor_booked_counts(UUID, DATE, DATE) TO authenticated, service_role;

-- ============================================================
-- 3. Anonymous live queue summary for a doctor on a date (token numbers only, zero PII)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_doctor_queue_status(
  p_doctor_id UUID,
  p_date DATE
)
RETURNS TABLE (
  now_serving_token INTEGER,
  waiting_token_numbers INTEGER[],
  waiting_count INTEGER,
  completed_count INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (
      SELECT t1.token_number
      FROM public.tokens t1
      WHERE t1.doctor_id = p_doctor_id
        AND t1.appointment_date = p_date
        AND t1.status = 'In Progress'
      ORDER BY t1.token_number ASC
      LIMIT 1
    ) AS now_serving_token,
    COALESCE(
      ARRAY(
        SELECT t2.token_number
        FROM public.tokens t2
        WHERE t2.doctor_id = p_doctor_id
          AND t2.appointment_date = p_date
          AND t2.status = 'Waiting'
        ORDER BY t2.token_number ASC
      ),
      ARRAY[]::INTEGER[]
    ) AS waiting_token_numbers,
    (
      SELECT COUNT(*)::INTEGER
      FROM public.tokens t3
      WHERE t3.doctor_id = p_doctor_id
        AND t3.appointment_date = p_date
        AND t3.status = 'Waiting'
    ) AS waiting_count,
    (
      SELECT COUNT(*)::INTEGER
      FROM public.tokens t4
      WHERE t4.doctor_id = p_doctor_id
        AND t4.appointment_date = p_date
        AND t4.status = 'Completed'
    ) AS completed_count;
$$;

REVOKE ALL ON FUNCTION public.get_doctor_queue_status(UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_doctor_queue_status(UUID, DATE) TO authenticated, service_role;

-- Refresh PostgREST schema cache so RPCs are immediately callable
NOTIFY pgrst, 'reload schema';
