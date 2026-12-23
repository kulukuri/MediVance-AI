-- ============================================================================
-- MediVance AI / RiskWise AI - Supabase PostgreSQL Schema & Storage Migration
-- ============================================================================
-- This script is idempotent (safe to run multiple times).
-- Section A: Existing tables referenced in the codebase (+ missing columns)
-- Section B: New tables required for persistence, deletion, uploads & admin
-- Section C: Supabase Storage bucket & RLS guidance
-- ============================================================================

-- Ensure pgcrypto is available for gen_random_uuid()
create extension if not exists pgcrypto;

-- ============================================================================
-- SECTION A: Existing Tables (ensure columns needed by modular backend exist)
-- ============================================================================

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  username text,
  full_name text not null,
  role text not null default 'patient' check (role in ('patient', 'doctor', 'admin')),
  mrd_no text,
  age integer,
  sex text,
  residence_type text,
  password_hash text,
  registration_number text,
  specialization text,
  hospital_affiliation text,
  is_verified boolean not null default true,
  verification_status text not null default 'verified',
  is_active boolean not null default true,
  preferred_language text not null default 'en',
  auth_provider text not null default 'local',
  supabase_auth_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_users add column if not exists username text;
alter table public.app_users add column if not exists mrd_no text;
alter table public.app_users add column if not exists age integer;
alter table public.app_users add column if not exists sex text;
alter table public.app_users add column if not exists residence_type text;
alter table public.app_users add column if not exists password_hash text;
alter table public.app_users add column if not exists registration_number text;
alter table public.app_users add column if not exists specialization text;
alter table public.app_users add column if not exists hospital_affiliation text;
alter table public.app_users add column if not exists is_verified boolean not null default true;
alter table public.app_users add column if not exists verification_status text not null default 'verified';
alter table public.app_users add column if not exists is_active boolean not null default true;
alter table public.app_users add column if not exists preferred_language text not null default 'en';
alter table public.app_users add column if not exists auth_provider text not null default 'local';
alter table public.app_users add column if not exists supabase_auth_id uuid;
alter table public.app_users add column if not exists created_at timestamptz not null default now();
alter table public.app_users add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_app_users_mrd_no on public.app_users (upper(mrd_no));
create index if not exists idx_app_users_username on public.app_users (lower(username));
create index if not exists idx_app_users_role on public.app_users (role);

-- Live encounters table
create table if not exists public.live_encounters (
  encounter_id text primary key,
  mrd_no text not null,
  admission_date text not null,
  discharge_date text,
  outcome text not null default 'ACTIVE',
  age double precision,
  gender text,
  rural text,
  systolic_bp_mmhg double precision,
  diastolic_bp_mmhg double precision,
  heart_rate_bpm double precision,
  spo2_pct double precision,
  risk_score double precision,
  risk_category text,
  trust_score double precision,
  trust_level text,
  shadow_alerts text,
  carebridge_support text,
  raw_features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.live_encounters add column if not exists trust_score double precision;
alter table public.live_encounters add column if not exists trust_level text;
alter table public.live_encounters add column if not exists shadow_alerts text;
alter table public.live_encounters add column if not exists carebridge_support text;
alter table public.live_encounters add column if not exists raw_features jsonb not null default '{}'::jsonb;
alter table public.live_encounters add column if not exists created_at timestamptz not null default now();

create index if not exists idx_live_encounters_mrd on public.live_encounters (upper(mrd_no));

-- Lab results table
create table if not exists public.lab_results (
  id uuid primary key default gen_random_uuid(),
  mrd_no text not null,
  encounter_id text,
  test_code text not null,
  test_name text not null,
  value_numeric double precision not null,
  unit text,
  provenance text default 'Doctor Encounter Lab',
  measured_at timestamptz not null default now()
);

alter table public.lab_results add column if not exists encounter_id text;
alter table public.lab_results add column if not exists test_code text;
alter table public.lab_results add column if not exists unit text;
alter table public.lab_results add column if not exists provenance text default 'Doctor Encounter Lab';
alter table public.lab_results add column if not exists measured_at timestamptz not null default now();

create index if not exists idx_lab_results_mrd on public.lab_results (upper(mrd_no));

-- Acknowledged alerts table
create table if not exists public.acknowledged_alerts (
  alert_id text primary key,
  acknowledged_by text default 'clinician',
  acknowledged_at timestamptz not null default now()
);

alter table public.acknowledged_alerts add column if not exists acknowledged_at timestamptz not null default now();

-- Care plans table
create table if not exists public.care_plans (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null,
  clinical_notes text not null,
  follow_up_instructions text,
  requested_tests jsonb not null default '[]'::jsonb,
  created_by text,
  created_at timestamptz not null default now()
);

alter table public.care_plans add column if not exists created_by text;
alter table public.care_plans add column if not exists created_at timestamptz not null default now();

create index if not exists idx_care_plans_patient on public.care_plans (upper(patient_id));

-- Medications table
create table if not exists public.medications (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null,
  name text not null,
  dosage text not null,
  schedule_time text not null,
  prescribed_by text,
  created_at timestamptz not null default now()
);

alter table public.medications add column if not exists prescribed_by text;
alter table public.medications add column if not exists created_at timestamptz not null default now();

create index if not exists idx_medications_patient on public.medications (upper(patient_id));

-- Triage overrides table
create table if not exists public.triage_overrides (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null,
  priority_level text not null,
  override_reason text not null,
  overridden_by text,
  created_at timestamptz not null default now()
);

alter table public.triage_overrides add column if not exists overridden_by text;
alter table public.triage_overrides add column if not exists created_at timestamptz not null default now();

create index if not exists idx_triage_overrides_patient on public.triage_overrides (upper(patient_id));

-- ============================================================================
-- SECTION B: New Tables Required for Full Persistence & Admin Console
-- ============================================================================

-- 1. Deleted/archived patients exclusion list (keeps Parquet MRDs removed)
create table if not exists public.deleted_patients (
  mrd_no text primary key,
  patient_name text,
  deleted_by text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  deleted_at timestamptz not null default now()
);

-- 2. Persistent patient health wizard profiles (SDOH, lifestyle, vitals, conditions)
create table if not exists public.patient_health_profiles (
  mrd_no text primary key,
  profile_data jsonb not null default '{}'::jsonb,
  provenance_map jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- 3. Persistent appointments
create table if not exists public.appointments (
  id text primary key,
  mrd_no text not null,
  doctor_id text,
  doctor_name text not null,
  specialization text,
  consultation_type text not null default 'Follow-up Consultation',
  scheduled_at timestamptz not null,
  reason text,
  status text not null default 'scheduled',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.appointments add column if not exists specialization text;

create index if not exists idx_appointments_mrd on public.appointments (upper(mrd_no));
create index if not exists idx_appointments_doctor on public.appointments (doctor_id);

-- 4. Uploaded medical reports & documents metadata
create table if not exists public.medical_documents (
  id text primary key,
  mrd_no text not null,
  file_name text not null,
  document_type text not null default 'report',
  storage_path text not null,
  storage_provider text not null default 'supabase_storage',
  mime_type text,
  file_size_bytes bigint,
  extracted_confirmed boolean not null default false,
  shared_with_doctor_id text,
  uploaded_by text,
  uploaded_at timestamptz not null default now()
);

create index if not exists idx_medical_documents_mrd on public.medical_documents (upper(mrd_no));

-- 5. Medication adherence logs
create table if not exists public.medication_logs (
  id uuid primary key default gen_random_uuid(),
  medication_id text not null,
  mrd_no text not null,
  status text not null check (status in ('taken', 'missed', 'skipped')),
  logged_at timestamptz not null default now()
);

create index if not exists idx_medication_logs_med on public.medication_logs (medication_id);

-- 6. Patient consent records
create table if not exists public.patient_consents (
  id uuid primary key default gen_random_uuid(),
  mrd_no text not null,
  consent_type text not null,
  granted boolean not null default true,
  recorded_at timestamptz not null default now()
);

create index if not exists idx_patient_consents_mrd on public.patient_consents (upper(mrd_no));

-- 7. Doctor-patient secure messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_user_id text not null,
  recipient_user_id text not null,
  content text not null,
  sent_at timestamptz not null default now()
);

create index if not exists idx_messages_participants on public.messages (sender_user_id, recipient_user_id);

-- 8. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text,
  mrd_no text,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 9. Admin security audit logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id text,
  actor_role text,
  actor_email text,
  action text not null,
  resource_type text not null,
  resource_id text,
  status_code integer not null default 200,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);

-- 10. Model registry (Admin Models Console)
create table if not exists public.model_registry (
  id text primary key,
  model_name text not null,
  version text not null default '1.0.0',
  stage text not null default 'Production',
  metrics jsonb not null default '{}'::jsonb,
  mlflow_run_id text,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- 11. Drift & fairness check history
create table if not exists public.drift_reports (
  id uuid primary key default gen_random_uuid(),
  model_name text not null,
  drift jsonb not null default '{}'::jsonb,
  fairness jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- SECTION C: Storage Bucket for Medical Reports
-- ============================================================================
-- Create a PRIVATE storage bucket named "medical-reports" in Supabase Storage:
insert into storage.buckets (id, name, public)
values ('medical-reports', 'medical-reports', false)
on conflict (id) do nothing;

-- NOTE: The backend uses SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS safely
-- while enforcing strict role/ownership checks on every FastAPI endpoint.
-- Keep RLS enabled on all tables above so anon/browser keys cannot read or
-- modify patient data directly.
alter table public.app_users enable row level security;
alter table public.live_encounters enable row level security;
alter table public.lab_results enable row level security;
alter table public.acknowledged_alerts enable row level security;
alter table public.care_plans enable row level security;
alter table public.medications enable row level security;
alter table public.triage_overrides enable row level security;
alter table public.deleted_patients enable row level security;
alter table public.patient_health_profiles enable row level security;
alter table public.appointments enable row level security;
alter table public.medical_documents enable row level security;
alter table public.medication_logs enable row level security;
alter table public.patient_consents enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.model_registry enable row level security;
alter table public.drift_reports enable row level security;
