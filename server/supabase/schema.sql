-- SmartQueue PostgreSQL Schema for Supabase
-- Copy and run this entire script in your Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users table (patients and doctors)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  age INTEGER CHECK (age IS NULL OR (age >= 0 AND age <= 150)),
  gender TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  qualification TEXT NOT NULL DEFAULT '',
  available_timings TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_department ON public.users (role, department);

-- 2. Queue tokens table (daily sequential token per doctor & appointment_date)
CREATE TABLE IF NOT EXISTS public.tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  department TEXT NOT NULL,
  appointment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  date TEXT NOT NULL DEFAULT (CURRENT_DATE::text),
  token_number INTEGER NOT NULL CHECK (token_number >= 1),
  status TEXT NOT NULL DEFAULT 'Waiting' CHECK (status IN ('Waiting', 'In Progress', 'Completed', 'Cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_doctor_date_token UNIQUE (doctor_id, date, token_number),
  CONSTRAINT uq_doctor_appointment_date_token UNIQUE (doctor_id, appointment_date, token_number)
);

CREATE INDEX IF NOT EXISTS idx_tokens_patient ON public.tokens (patient_id, date, token_number);
CREATE INDEX IF NOT EXISTS idx_tokens_doctor_date ON public.tokens (doctor_id, date, token_number);
CREATE INDEX IF NOT EXISTS idx_tokens_doctor_appointment_date ON public.tokens (doctor_id, appointment_date, token_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_doctor_active_appointment_date
  ON public.tokens (patient_id, doctor_id, appointment_date)
  WHERE status IN ('Waiting', 'In Progress');

-- 3. Medical reports & prescriptions table
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id UUID NOT NULL UNIQUE REFERENCES public.tokens(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  notes TEXT NOT NULL DEFAULT '',
  medicines JSONB NOT NULL DEFAULT '[]'::jsonb,
  advice TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_patient ON public.reports (patient_id, created_at DESC);

-- Enable Row Level Security (Express backend uses SUPABASE_SECRET_KEY)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Restrict direct PostgREST access: anon gets nothing; authenticated gets only scoped access
REVOKE ALL ON TABLE public.users, public.tokens, public.reports FROM anon, authenticated;

-- Authenticated users (patients/doctors) can only SELECT public doctor fields on users
GRANT SELECT (id, role, name, department, qualification, available_timings, created_at, updated_at)
  ON public.users TO authenticated;

DROP POLICY IF EXISTS "users_select_doctors_public_or_own" ON public.users;
CREATE POLICY "users_select_doctors_public_or_own"
  ON public.users
  FOR SELECT
  TO authenticated
  USING (role = 'doctor' OR id = auth.uid());

-- Patients can read & insert their own tokens; doctors can read & update their own appointments
GRANT SELECT, INSERT, UPDATE ON public.tokens TO authenticated;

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

-- Patients can read only their own reports; doctors can read/create reports for their patients
GRANT SELECT, INSERT ON public.reports TO authenticated;

DROP POLICY IF EXISTS "reports_select_own" ON public.reports;
CREATE POLICY "reports_select_own"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (patient_id = auth.uid() OR doctor_id = auth.uid());

DROP POLICY IF EXISTS "reports_insert_doctor" ON public.reports;
CREATE POLICY "reports_insert_doctor"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (doctor_id = auth.uid());

-- Grant privileges to service_role (used by SUPABASE_SECRET_KEY)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.users, public.tokens, public.reports TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
