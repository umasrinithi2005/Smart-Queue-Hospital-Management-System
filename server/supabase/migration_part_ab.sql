-- SmartQueue Migration: Part A (10 Departments) & Part B (Appointment Date Selection + Atomic Token RPC)
-- Run these statements in order in your Supabase Dashboard -> SQL Editor.

-- ============================================================
-- 1. Tokens: Add appointment_date column & backfill from date
-- ============================================================
ALTER TABLE public.tokens
  ADD COLUMN IF NOT EXISTS appointment_date DATE NOT NULL DEFAULT CURRENT_DATE;

UPDATE public.tokens
SET appointment_date = date::date
WHERE date ~ '^\d{4}-\d{2}-\d{2}$'
  AND appointment_date IS DISTINCT FROM date::date;

-- Keep legacy `date` text column and `appointment_date` synced on every insert/update
CREATE OR REPLACE FUNCTION public.sync_token_dates()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.appointment_date IS NULL AND NEW.date ~ '^\d{4}-\d{2}-\d{2}$' THEN
    NEW.appointment_date := NEW.date::date;
  ELSIF NEW.appointment_date IS NOT NULL THEN
    NEW.date := NEW.appointment_date::text;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_token_dates ON public.tokens;
CREATE TRIGGER trg_sync_token_dates
  BEFORE INSERT OR UPDATE ON public.tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_token_dates();

-- ============================================================
-- 2. Unique Constraints & Duplicate Active Booking Protection
-- ============================================================
ALTER TABLE public.tokens
  DROP CONSTRAINT IF EXISTS uq_doctor_appointment_date_token;

ALTER TABLE public.tokens
  ADD CONSTRAINT uq_doctor_appointment_date_token
  UNIQUE (doctor_id, appointment_date, token_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_doctor_active_appointment_date
  ON public.tokens (patient_id, doctor_id, appointment_date)
  WHERE status IN ('Waiting', 'In Progress');

CREATE INDEX IF NOT EXISTS idx_tokens_doctor_appointment_date
  ON public.tokens (doctor_id, appointment_date, token_number);

-- ============================================================
-- 3. Atomic RPC Function for Per-Doctor, Per-Date Token Numbering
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
GRANT EXECUTE ON FUNCTION public.book_doctor_token(UUID, UUID, TEXT, DATE) TO service_role;

-- ============================================================
-- 4. Row Level Security Policies on public.tokens
-- ============================================================
ALTER TABLE public.tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tokens FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tokens TO authenticated;

DROP POLICY IF EXISTS "tokens_select_own" ON public.tokens;
CREATE POLICY "tokens_select_own"
  ON public.tokens
  FOR SELECT
  TO authenticated
  USING (patient_id = auth.uid() OR doctor_id = auth.uid());

DROP POLICY IF EXISTS "tokens_insert_patient_own" ON public.tokens;
CREATE POLICY "tokens_insert_patient_own"
  ON public.tokens
  FOR INSERT
  TO authenticated
  WITH CHECK (patient_id = auth.uid());

DROP POLICY IF EXISTS "tokens_update_own" ON public.tokens;
CREATE POLICY "tokens_update_own"
  ON public.tokens
  FOR UPDATE
  TO authenticated
  USING (patient_id = auth.uid() OR doctor_id = auth.uid())
  WITH CHECK (patient_id = auth.uid() OR doctor_id = auth.uid());
