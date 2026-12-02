-- === supabase/migrations/20261201000001_initial_schema.sql ===
-- AdmitFlow Database Schema - Phase 1
-- All 20 core tables with UUID PKs, integer paise monetary fields, constraints, and indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. organizations
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  email text,
  phone text,
  address text,
  logo_url text,
  is_demo boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  settings jsonb NOT NULL DEFAULT '{
    "duplicate_check_mobile": true,
    "duplicate_check_email": false,
    "email_notifications_enabled": false,
    "whatsapp_notifications_enabled": false
  }'::jsonb,
  payment_gateway_settings jsonb NOT NULL DEFAULT '{
    "provider": "razorpay",
    "mode": "test",
    "live_enabled": false,
    "webhook_configured": false,
    "business_approved": false,
    "allow_partial_payments": true
  }'::jsonb,
  reminder_settings jsonb NOT NULL DEFAULT '{
    "enabled": true,
    "days_before_due": [7, 3, 1],
    "remind_on_due_date": true,
    "overdue_interval_days": 3
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_code text NOT NULL,
  username text NOT NULL,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  phone text NOT NULL,
  whatsapp_number text,
  avatar_url text,
  role text NOT NULL CHECK (
    role IN ('main_consultant', 'head', 'manager', 'admission_agent', 'sub_agent', 'referral_person')
  ),
  is_active boolean NOT NULL DEFAULT true,
  is_invited boolean NOT NULL DEFAULT false,
  invited_at timestamptz,
  last_login_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_code),
  UNIQUE (organization_id, username)
);

CREATE INDEX idx_profiles_org_role ON public.profiles(organization_id, role);
CREATE INDEX idx_profiles_org_active ON public.profiles(organization_id, is_active);
CREATE INDEX idx_profiles_phone ON public.profiles(organization_id, phone);

-- 3. user_hierarchy (unlimited levels via parent_id + materialized ancestor path)
CREATE TABLE public.user_hierarchy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  root_consultant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  depth integer NOT NULL DEFAULT 0 CHECK (depth >= 0),
  path uuid[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id IS DISTINCT FROM user_id)
);

CREATE INDEX idx_user_hierarchy_org ON public.user_hierarchy(organization_id);
CREATE INDEX idx_user_hierarchy_parent ON public.user_hierarchy(parent_id);
CREATE INDEX idx_user_hierarchy_path_gin ON public.user_hierarchy USING GIN (path);

-- 4. user_permissions
CREATE TABLE public.user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  can_create_subordinates boolean NOT NULL DEFAULT false,
  can_reassign_users boolean NOT NULL DEFAULT false,
  can_manage_colleges boolean NOT NULL DEFAULT false,
  can_manage_courses boolean NOT NULL DEFAULT false,
  can_view_team_financials boolean NOT NULL DEFAULT false,
  can_record_payments boolean NOT NULL DEFAULT true,
  can_verify_payments boolean NOT NULL DEFAULT false,
  can_reverse_payments boolean NOT NULL DEFAULT false,
  can_manage_commissions boolean NOT NULL DEFAULT false,
  can_approve_commissions boolean NOT NULL DEFAULT false,
  can_pay_commissions boolean NOT NULL DEFAULT false,
  can_manage_expenses boolean NOT NULL DEFAULT false,
  can_approve_expenses boolean NOT NULL DEFAULT false,
  can_verify_documents boolean NOT NULL DEFAULT false,
  can_delete_documents boolean NOT NULL DEFAULT false,
  can_import_excel boolean NOT NULL DEFAULT false,
  can_export_reports boolean NOT NULL DEFAULT false,
  can_manage_gateway boolean NOT NULL DEFAULT false,
  can_view_activity_logs boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_permissions_org ON public.user_permissions(organization_id);

-- 5. students
CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  student_code text NOT NULL,
  full_name text NOT NULL,
  date_of_birth date,
  gender text CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  mobile text NOT NULL,
  whatsapp_number text,
  email text,
  parent_name text,
  parent_contact text,
  address text,
  district text,
  state text,
  pin_code text,
  tenth_marks text,
  twelfth_marks text,
  education_board text,
  passing_year integer,
  diploma_details text,
  entrance_exam_details text,
  previous_qualification text,
  original_referral_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_head_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  main_consultant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  referral_source text,
  registered_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, student_code),
  UNIQUE (organization_id, mobile)
);

CREATE INDEX idx_students_org ON public.students(organization_id);
CREATE INDEX idx_students_agent ON public.students(assigned_agent_id);
CREATE INDEX idx_students_head ON public.students(assigned_head_id);
CREATE INDEX idx_students_referral ON public.students(original_referral_user_id);
CREATE INDEX idx_students_name ON public.students(organization_id, full_name);

-- 6. student_documents
CREATE TABLE public.student_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (
    category IN (
      'tenth_marksheet',
      'twelfth_marksheet',
      'transfer_certificate',
      'community_certificate',
      'income_certificate',
      'aadhaar_card',
      'passport_photo',
      'signature',
      'migration_certificate',
      'entrance_scorecard',
      'other'
    )
  ),
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/jpg', 'image/png')),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  rejection_reason text,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_student_documents_student ON public.student_documents(student_id);
CREATE INDEX idx_student_documents_org_status ON public.student_documents(organization_id, verification_status);

-- 7. colleges
CREATE TABLE public.colleges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  address text,
  district text,
  state text,
  contact_number text,
  email text,
  representative_name text,
  admission_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

CREATE INDEX idx_colleges_org_active ON public.colleges(organization_id, is_active);

-- 8. courses
CREATE TABLE public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  college_id uuid NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  name text NOT NULL,
  department text,
  duration text,
  eligibility text,
  course_fee_paise bigint NOT NULL DEFAULT 0 CHECK (course_fee_paise >= 0),
  academic_year text NOT NULL,
  available_seats integer NOT NULL DEFAULT 0 CHECK (available_seats >= 0),
  admission_type text NOT NULL DEFAULT 'regular',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_courses_college ON public.courses(college_id);
CREATE INDEX idx_courses_org ON public.courses(organization_id, is_active);

-- 9. admissions
CREATE TABLE public.admissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  admission_code text NOT NULL,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  college_id uuid NOT NULL REFERENCES public.colleges(id) ON DELETE RESTRICT,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  admission_type text NOT NULL DEFAULT 'regular',
  academic_year text NOT NULL,
  application_date date NOT NULL DEFAULT CURRENT_DATE,
  confirmation_date date,
  application_ref_number text,
  status text NOT NULL DEFAULT 'new_enquiry' CHECK (
    status IN (
      'new_enquiry',
      'contacted',
      'interested',
      'documents_pending',
      'application_submitted',
      'under_review',
      'admission_confirmed',
      'payment_pending',
      'completed',
      'rejected',
      'cancelled'
    )
  ),
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_amount_paise bigint NOT NULL DEFAULT 0 CHECK (total_amount_paise >= 0),
  received_amount_paise bigint NOT NULL DEFAULT 0 CHECK (received_amount_paise >= 0),
  pending_amount_paise bigint GENERATED ALWAYS AS (GREATEST(total_amount_paise - received_amount_paise, 0)) STORED,
  payment_due_date date,
  payment_status text GENERATED ALWAYS AS (
    CASE
      WHEN total_amount_paise = 0 THEN 'paid'
      WHEN received_amount_paise = 0 THEN 'unpaid'
      WHEN received_amount_paise >= total_amount_paise THEN 'paid'
      ELSE 'partial'
    END
  ) STORED,
  assigned_agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_head_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, admission_code)
);

CREATE INDEX idx_admissions_org_status ON public.admissions(organization_id, status);
CREATE INDEX idx_admissions_student ON public.admissions(student_id);
CREATE INDEX idx_admissions_agent ON public.admissions(assigned_agent_id);
CREATE INDEX idx_admissions_head ON public.admissions(assigned_head_id);
CREATE INDEX idx_admissions_due_date ON public.admissions(organization_id, payment_due_date);

-- 10. payments
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  payment_code text NOT NULL,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  admission_id uuid NOT NULL REFERENCES public.admissions(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise <> 0),
  payment_date timestamptz NOT NULL DEFAULT now(),
  payment_method text NOT NULL CHECK (
    payment_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'razorpay', 'wallet', 'netbanking')
  ),
  transaction_reference text,
  payment_proof_path text,
  collected_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'verified', 'rejected', 'reversed')
  ),
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  is_reversal boolean NOT NULL DEFAULT false,
  reverses_payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  authorized_overpayment boolean NOT NULL DEFAULT false,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, payment_code),
  CHECK ((is_reversal = false AND amount_paise > 0) OR (is_reversal = true AND amount_paise < 0))
);

CREATE INDEX idx_payments_admission ON public.payments(admission_id);
CREATE INDEX idx_payments_org_status ON public.payments(organization_id, verification_status);
CREATE INDEX idx_payments_date ON public.payments(organization_id, payment_date DESC);

-- 11. commission_rules
CREATE TABLE public.commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  college_id uuid REFERENCES public.colleges(id) ON DELETE SET NULL,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  role_target text NOT NULL DEFAULT 'multi_level' CHECK (
    role_target IN ('head', 'manager', 'admission_agent', 'sub_agent', 'referral_person', 'multi_level')
  ),
  calculation_type text NOT NULL DEFAULT 'fixed' CHECK (calculation_type IN ('fixed', 'percentage')),
  fixed_amount_paise bigint NOT NULL DEFAULT 0 CHECK (fixed_amount_paise >= 0),
  percentage_bps integer NOT NULL DEFAULT 0 CHECK (percentage_bps >= 0 AND percentage_bps <= 10000),
  head_fixed_paise bigint NOT NULL DEFAULT 0 CHECK (head_fixed_paise >= 0),
  head_percentage_bps integer NOT NULL DEFAULT 0 CHECK (head_percentage_bps >= 0 AND head_percentage_bps <= 10000),
  agent_fixed_paise bigint NOT NULL DEFAULT 0 CHECK (agent_fixed_paise >= 0),
  agent_percentage_bps integer NOT NULL DEFAULT 0 CHECK (agent_percentage_bps >= 0 AND agent_percentage_bps <= 10000),
  sub_agent_fixed_paise bigint NOT NULL DEFAULT 0 CHECK (sub_agent_fixed_paise >= 0),
  sub_agent_percentage_bps integer NOT NULL DEFAULT 0 CHECK (sub_agent_percentage_bps >= 0 AND sub_agent_percentage_bps <= 10000),
  min_admission_amount_paise bigint NOT NULL DEFAULT 0 CHECK (min_admission_amount_paise >= 0),
  eligibility_trigger text NOT NULL DEFAULT 'admission_confirmed' CHECK (
    eligibility_trigger IN ('admission_confirmed', 'partial_payment', 'full_payment')
  ),
  priority integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_commission_rules_org ON public.commission_rules(organization_id, is_active);

-- 12. commissions
CREATE TABLE public.commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  commission_code text NOT NULL,
  admission_id uuid NOT NULL REFERENCES public.admissions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  rule_id uuid REFERENCES public.commission_rules(id) ON DELETE SET NULL,
  rule_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  beneficiary_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  beneficiary_role text NOT NULL,
  level_depth integer NOT NULL DEFAULT 1,
  base_admission_amount_paise bigint NOT NULL CHECK (base_admission_amount_paise >= 0),
  commission_amount_paise bigint NOT NULL CHECK (commission_amount_paise >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  paid_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  paid_at timestamptz,
  payout_reference text,
  payout_method text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, commission_code),
  UNIQUE (admission_id, beneficiary_user_id, beneficiary_role)
);

CREATE INDEX idx_commissions_org_status ON public.commissions(organization_id, status);
CREATE INDEX idx_commissions_beneficiary ON public.commissions(beneficiary_user_id);

-- 13. expenses
CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  expense_code text NOT NULL,
  category text NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  description text NOT NULL,
  receipt_path text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, expense_code)
);

CREATE INDEX idx_expenses_org_date ON public.expenses(organization_id, expense_date DESC);

-- 14. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (
    type IN (
      'student_registered',
      'subordinate_created',
      'admission_submitted',
      'admission_confirmed',
      'document_uploaded',
      'document_rejected',
      'payment_received',
      'payment_failed',
      'payment_overdue',
      'payment_reminder',
      'commission_approved',
      'commission_paid',
      'excel_import_completed',
      'system'
    )
  ),
  title text NOT NULL,
  message text NOT NULL,
  entity_type text,
  entity_id uuid,
  action_url text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  email_status text NOT NULL DEFAULT 'not_configured' CHECK (
    email_status IN ('not_configured', 'pending', 'sent', 'failed', 'skipped')
  ),
  whatsapp_status text NOT NULL DEFAULT 'not_configured' CHECK (
    whatsapp_status IN ('not_configured', 'pending', 'sent', 'failed', 'skipped')
  ),
  delivery_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- 15. payment_reminders
CREATE TABLE public.payment_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  admission_id uuid NOT NULL REFERENCES public.admissions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (
    event_type IN (
      'due_in_advance',
      'due_today',
      'overdue',
      'payment_received',
      'verification_pending',
      'payment_completed'
    )
  ),
  scheduled_for date NOT NULL,
  pending_amount_paise bigint NOT NULL DEFAULT 0 CHECK (pending_amount_paise >= 0),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'dismissed', 'failed')),
  notified_user_ids uuid[] NOT NULL DEFAULT '{}',
  sent_at timestamptz,
  dedupe_key text NOT NULL,
  message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, dedupe_key)
);

CREATE INDEX idx_payment_reminders_org_date ON public.payment_reminders(organization_id, scheduled_for);

-- 16. activity_logs
CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  previous_value jsonb,
  new_value jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_activity_logs_org_date ON public.activity_logs(organization_id, created_at DESC);
CREATE INDEX idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- 17. import_jobs
CREATE TABLE public.import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  file_name text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('xlsx', 'csv')),
  total_rows integer NOT NULL DEFAULT 0,
  success_count integer NOT NULL DEFAULT 0,
  failure_count integer NOT NULL DEFAULT 0,
  duplicate_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  error_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX idx_import_jobs_org ON public.import_jobs(organization_id, created_at DESC);

-- 18. payment_gateway_transactions
CREATE TABLE public.payment_gateway_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  admission_id uuid NOT NULL REFERENCES public.admissions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  initiated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'razorpay',
  mode text NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  razorpay_order_id text NOT NULL UNIQUE,
  razorpay_payment_id text UNIQUE,
  razorpay_signature text,
  razorpay_payment_link_id text,
  razorpay_qr_id text,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  method text,
  status text NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'attempted', 'authorized', 'captured', 'failed', 'cancelled', 'refunded', 'partially_refunded')
  ),
  signature_verified boolean NOT NULL DEFAULT false,
  webhook_verified boolean NOT NULL DEFAULT false,
  idempotency_key text NOT NULL,
  gateway_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  failure_reason text,
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, idempotency_key)
);

CREATE INDEX idx_pgw_tx_admission ON public.payment_gateway_transactions(admission_id);
CREATE INDEX idx_pgw_tx_org_status ON public.payment_gateway_transactions(organization_id, status);

-- 19. payment_refunds
CREATE TABLE public.payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  gateway_transaction_id uuid NOT NULL REFERENCES public.payment_gateway_transactions(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  reversal_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  razorpay_refund_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  initiated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  processed_at timestamptz,
  gateway_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_payment_refunds_org ON public.payment_refunds(organization_id, created_at DESC);

-- 20. hierarchy_history
CREATE TABLE public.hierarchy_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_parent_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_parent_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_role text,
  new_role text,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_hierarchy_history_user ON public.hierarchy_history(user_id, created_at DESC);


-- === supabase/migrations/20261201000002_functions_and_triggers.sql ===
-- AdmitFlow Database Functions, Triggers & Transactional Procedures

-- 1. Generic updated_at trigger
CREATE OR REPLACE FUNCTION public.fn_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_user_hierarchy_updated_at BEFORE UPDATE ON public.user_hierarchy FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_user_permissions_updated_at BEFORE UPDATE ON public.user_permissions FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_students_updated_at BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_student_documents_updated_at BEFORE UPDATE ON public.student_documents FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_colleges_updated_at BEFORE UPDATE ON public.colleges FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_courses_updated_at BEFORE UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_admissions_updated_at BEFORE UPDATE ON public.admissions FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_commission_rules_updated_at BEFORE UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_commissions_updated_at BEFORE UPDATE ON public.commissions FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_expenses_updated_at BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_payment_reminders_updated_at BEFORE UPDATE ON public.payment_reminders FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_pgw_tx_updated_at BEFORE UPDATE ON public.payment_gateway_transactions FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();
CREATE TRIGGER trg_payment_refunds_updated_at BEFORE UPDATE ON public.payment_refunds FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();

-- 2. Sequential human-readable code generator per organization
CREATE OR REPLACE FUNCTION public.fn_next_org_code(
  p_org_id uuid,
  p_prefix text,
  p_table_name text,
  p_col_name text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year text := to_char(now(), 'YYYY');
  v_pattern text := '^' || p_prefix || '-' || v_year || '-[0-9]+$';
  v_max integer := 0;
  v_sql text;
BEGIN
  v_sql := format(
    'SELECT COALESCE(MAX(CAST(split_part(%I, ''-'', 3) AS integer)), 0) FROM %I WHERE organization_id = $1 AND %I ~ $2',
    p_col_name, p_table_name, p_col_name
  );
  EXECUTE v_sql INTO v_max USING p_org_id, v_pattern;
  RETURN p_prefix || '-' || v_year || '-' || lpad((v_max + 1)::text, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_auto_student_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.student_code IS NULL OR btrim(NEW.student_code) = '' THEN
    NEW.student_code := public.fn_next_org_code(NEW.organization_id, 'STU', 'students', 'student_code');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_auto_admission_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.admission_code IS NULL OR btrim(NEW.admission_code) = '' THEN
    NEW.admission_code := public.fn_next_org_code(NEW.organization_id, 'ADM', 'admissions', 'admission_code');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_auto_payment_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.payment_code IS NULL OR btrim(NEW.payment_code) = '' THEN
    NEW.payment_code := public.fn_next_org_code(NEW.organization_id, 'PAY', 'payments', 'payment_code');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_auto_commission_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.commission_code IS NULL OR btrim(NEW.commission_code) = '' THEN
    NEW.commission_code := public.fn_next_org_code(NEW.organization_id, 'COM', 'commissions', 'commission_code');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_auto_expense_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.expense_code IS NULL OR btrim(NEW.expense_code) = '' THEN
    NEW.expense_code := public.fn_next_org_code(NEW.organization_id, 'EXP', 'expenses', 'expense_code');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_students_auto_code BEFORE INSERT ON public.students FOR EACH ROW EXECUTE FUNCTION public.fn_auto_student_code();
CREATE TRIGGER trg_admissions_auto_code BEFORE INSERT ON public.admissions FOR EACH ROW EXECUTE FUNCTION public.fn_auto_admission_code();
CREATE TRIGGER trg_payments_auto_code BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.fn_auto_payment_code();
CREATE TRIGGER trg_commissions_auto_code BEFORE INSERT ON public.commissions FOR EACH ROW EXECUTE FUNCTION public.fn_auto_commission_code();
CREATE TRIGGER trg_expenses_auto_code BEFORE INSERT ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.fn_auto_expense_code();

-- 3. Hierarchy integrity: unlimited levels, cycle prevention, path calculation, descendant sync
CREATE OR REPLACE FUNCTION public.fn_validate_hierarchy_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parent_org uuid;
  v_parent_depth integer;
  v_parent_path uuid[];
  v_parent_root uuid;
  v_cycle_found boolean := false;
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.depth := 0;
    NEW.path := '{}'::uuid[];
    IF NEW.root_consultant_id IS NULL THEN
      NEW.root_consultant_id := NEW.user_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.user_id THEN
    RAISE EXCEPTION 'Circular hierarchy relationship is not allowed (self-parent)';
  END IF;

  SELECT organization_id, depth, path, root_consultant_id
  INTO v_parent_org, v_parent_depth, v_parent_path, v_parent_root
  FROM public.user_hierarchy
  WHERE user_id = NEW.parent_id;

  IF v_parent_org IS NULL THEN
    RAISE EXCEPTION 'Parent user % does not exist in user_hierarchy', NEW.parent_id;
  END IF;

  IF v_parent_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'Parent user must belong to the same organization';
  END IF;

  -- Check for circular reference using recursive CTE across parent chain
  WITH RECURSIVE ancestors AS (
    SELECT user_id, parent_id
    FROM public.user_hierarchy
    WHERE user_id = NEW.parent_id
    UNION ALL
    SELECT uh.user_id, uh.parent_id
    FROM public.user_hierarchy uh
    JOIN ancestors a ON uh.user_id = a.parent_id
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE user_id = NEW.user_id) INTO v_cycle_found;

  IF v_cycle_found THEN
    RAISE EXCEPTION 'Circular hierarchy relationship detected for user %', NEW.user_id;
  END IF;

  NEW.depth := v_parent_depth + 1;
  NEW.path := v_parent_path || NEW.parent_id;
  NEW.root_consultant_id := v_parent_root;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_user_hierarchy_validate_before
BEFORE INSERT OR UPDATE OF parent_id, organization_id
ON public.user_hierarchy
FOR EACH ROW
EXECUTE FUNCTION public.fn_validate_hierarchy_before();

-- Update descendant paths and log hierarchy changes after insert/update
CREATE OR REPLACE FUNCTION public.fn_hierarchy_after_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.hierarchy_history (
      organization_id, user_id, previous_parent_id, new_parent_id,
      previous_role, new_role, changed_by, reason
    )
    SELECT
      NEW.organization_id, NEW.user_id, NULL, NEW.parent_id,
      NULL, p.role, COALESCE(v_actor, NEW.user_id), 'Initial hierarchy assignment'
    FROM public.profiles p WHERE p.id = NEW.user_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.parent_id IS DISTINCT FROM NEW.parent_id THEN
    -- Cascade path and depth updates to direct children (recursive trigger handles deeper descendants)
    UPDATE public.user_hierarchy
    SET
      path = NEW.path || NEW.user_id,
      depth = NEW.depth + 1,
      root_consultant_id = NEW.root_consultant_id
    WHERE parent_id = NEW.user_id;

    INSERT INTO public.hierarchy_history (
      organization_id, user_id, previous_parent_id, new_parent_id,
      previous_role, new_role, changed_by, reason
    )
    SELECT
      NEW.organization_id, NEW.user_id, OLD.parent_id, NEW.parent_id,
      p.role, p.role, v_actor, 'Hierarchy reassignment'
    FROM public.profiles p WHERE p.id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_user_hierarchy_after
AFTER INSERT OR UPDATE OF parent_id, path
ON public.user_hierarchy
FOR EACH ROW
EXECUTE FUNCTION public.fn_hierarchy_after_change();

-- 4. Protect original referral ownership on students
CREATE OR REPLACE FUNCTION public.fn_protect_student_referral()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.original_referral_user_id IS DISTINCT FROM NEW.original_referral_user_id THEN
    RAISE EXCEPTION 'Original referral ownership is immutable and cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_students_protect_referral
BEFORE UPDATE ON public.students
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_student_referral();

-- 5. Maintain admission status_history automatically
CREATE OR REPLACE FUNCTION public.fn_admission_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status_history IS NULL OR jsonb_array_length(NEW.status_history) = 0 THEN
      NEW.status_history := jsonb_build_array(
        jsonb_build_object(
          'status', NEW.status,
          'changed_at', now(),
          'changed_by', COALESCE(auth.uid(), NEW.created_by)
        )
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    v_entry := jsonb_build_object(
      'from_status', OLD.status,
      'status', NEW.status,
      'changed_at', now(),
      'changed_by', auth.uid()
    );
    NEW.status_history := COALESCE(OLD.status_history, '[]'::jsonb) || jsonb_build_array(v_entry);
    IF NEW.status = 'admission_confirmed' AND NEW.confirmation_date IS NULL THEN
      NEW.confirmation_date := CURRENT_DATE;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_admissions_status_history
BEFORE INSERT OR UPDATE ON public.admissions
FOR EACH ROW
EXECUTE FUNCTION public.fn_admission_status_history();

-- 6. Financial integrity on payments: no deletes, prevent overpayment, recalculate admission received_amount_paise
CREATE OR REPLACE FUNCTION public.fn_prevent_financial_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial records and audit logs cannot be deleted. Use a reversal transaction instead.';
END;
$$;

CREATE TRIGGER trg_payments_no_delete
BEFORE DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_financial_delete();

CREATE TRIGGER trg_commissions_no_delete
BEFORE DELETE ON public.commissions
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_financial_delete();

CREATE TRIGGER trg_activity_logs_immutable
BEFORE UPDATE OR DELETE ON public.activity_logs
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_financial_delete();

CREATE OR REPLACE FUNCTION public.fn_validate_payment_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total bigint;
  v_verified_sum bigint;
BEGIN
  SELECT total_amount_paise INTO v_total
  FROM public.admissions
  WHERE id = NEW.admission_id
  FOR UPDATE;

  IF v_total IS NULL THEN
    RAISE EXCEPTION 'Admission % not found', NEW.admission_id;
  END IF;

  IF NEW.verification_status = 'verified' AND NEW.is_reversal = false AND NEW.authorized_overpayment = false THEN
    SELECT COALESCE(SUM(amount_paise), 0) INTO v_verified_sum
    FROM public.payments
    WHERE admission_id = NEW.admission_id
      AND verification_status = 'verified'
      AND id IS DISTINCT FROM NEW.id;

    IF (v_verified_sum + NEW.amount_paise) > v_total THEN
      RAISE EXCEPTION 'Payment amount exceeds pending admission balance without overpayment authorization';
    END IF;
  END IF;

  IF NEW.verification_status = 'verified' AND NEW.verified_at IS NULL THEN
    NEW.verified_at := now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payments_validate_before
BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.fn_validate_payment_before();

CREATE OR REPLACE FUNCTION public.fn_sync_admission_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admission_id uuid := COALESCE(NEW.admission_id, OLD.admission_id);
  v_received bigint;
BEGIN
  SELECT COALESCE(SUM(amount_paise), 0) INTO v_received
  FROM public.payments
  WHERE admission_id = v_admission_id
    AND verification_status = 'verified';

  UPDATE public.admissions
  SET received_amount_paise = GREATEST(v_received, 0)
  WHERE id = v_admission_id;

  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_payments_sync_admission
AFTER INSERT OR UPDATE OF amount_paise, verification_status
ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_admission_received();

-- 7. Protect earned commissions from retroactive rule/amount tampering
CREATE OR REPLACE FUNCTION public.fn_protect_commission_amount()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.commission_amount_paise IS DISTINCT FROM NEW.commission_amount_paise
     OR OLD.rule_snapshot IS DISTINCT FROM NEW.rule_snapshot
     OR OLD.beneficiary_user_id IS DISTINCT FROM NEW.beneficiary_user_id THEN
    RAISE EXCEPTION 'Earned commission amount, beneficiary, and rule snapshot are immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_commissions_protect_amount
BEFORE UPDATE ON public.commissions
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_commission_amount();

-- 8. Recursive Hierarchy Tree RPC with real database metrics
CREATE OR REPLACE FUNCTION public.fn_get_hierarchy_subtree(
  p_org_id uuid,
  p_root_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  user_id uuid,
  parent_id uuid,
  user_code text,
  username text,
  full_name text,
  email text,
  phone text,
  avatar_url text,
  role text,
  is_active boolean,
  depth integer,
  path uuid[],
  direct_subordinates_count bigint,
  total_students_referred bigint,
  total_confirmed_admissions bigint,
  total_admission_amount_paise bigint,
  total_received_amount_paise bigint,
  total_pending_amount_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE tree AS (
    SELECT uh.user_id, uh.parent_id, uh.depth, uh.path
    FROM public.user_hierarchy uh
    WHERE uh.organization_id = p_org_id
      AND (
        (p_root_user_id IS NULL AND uh.parent_id IS NULL)
        OR uh.user_id = p_root_user_id
      )
    UNION ALL
    SELECT child.user_id, child.parent_id, child.depth, child.path
    FROM public.user_hierarchy child
    JOIN tree t ON child.parent_id = t.user_id
    WHERE child.organization_id = p_org_id
  )
  SELECT
    p.id AS user_id,
    t.parent_id,
    p.user_code,
    p.username,
    p.full_name,
    p.email,
    p.phone,
    p.avatar_url,
    p.role,
    p.is_active,
    t.depth,
    t.path,
    (SELECT count(*) FROM public.user_hierarchy c WHERE c.parent_id = p.id) AS direct_subordinates_count,
    (SELECT count(*) FROM public.students s WHERE s.organization_id = p_org_id AND (s.assigned_agent_id = p.id OR s.original_referral_user_id = p.id OR s.assigned_head_id = p.id)) AS total_students_referred,
    (SELECT count(*) FROM public.admissions a WHERE a.organization_id = p_org_id AND a.status IN ('admission_confirmed', 'payment_pending', 'completed') AND (a.assigned_agent_id = p.id OR a.assigned_head_id = p.id)) AS total_confirmed_admissions,
    (SELECT COALESCE(sum(a.total_amount_paise), 0)::bigint FROM public.admissions a WHERE a.organization_id = p_org_id AND a.status <> 'cancelled' AND a.status <> 'rejected' AND (a.assigned_agent_id = p.id OR a.assigned_head_id = p.id)) AS total_admission_amount_paise,
    (SELECT COALESCE(sum(a.received_amount_paise), 0)::bigint FROM public.admissions a WHERE a.organization_id = p_org_id AND a.status <> 'cancelled' AND a.status <> 'rejected' AND (a.assigned_agent_id = p.id OR a.assigned_head_id = p.id)) AS total_received_amount_paise,
    (SELECT COALESCE(sum(a.pending_amount_paise), 0)::bigint FROM public.admissions a WHERE a.organization_id = p_org_id AND a.status <> 'cancelled' AND a.status <> 'rejected' AND (a.assigned_agent_id = p.id OR a.assigned_head_id = p.id)) AS total_pending_amount_paise
  FROM tree t
  JOIN public.profiles p ON p.id = t.user_id
  ORDER BY t.depth ASC, p.created_at ASC;
$$;

-- 9. Safe Demo Data Cleanup Procedure (only deletes records inside organizations marked is_demo = true)
CREATE OR REPLACE FUNCTION public.fn_cleanup_demo_data(p_demo_org_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_orgs integer := 0;
BEGIN
  IF p_demo_org_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_demo_org_id AND is_demo = true) THEN
      RAISE EXCEPTION 'Refusing cleanup: organization % is not flagged as is_demo = true', p_demo_org_id;
    END IF;
    -- Temporarily disable delete-protection triggers only for demo org cleanup
    ALTER TABLE public.payments DISABLE TRIGGER trg_payments_no_delete;
    ALTER TABLE public.commissions DISABLE TRIGGER trg_commissions_no_delete;
    ALTER TABLE public.activity_logs DISABLE TRIGGER trg_activity_logs_immutable;

    DELETE FROM public.organizations WHERE id = p_demo_org_id AND is_demo = true;
    GET DIAGNOSTICS v_deleted_orgs = ROW_COUNT;

    ALTER TABLE public.payments ENABLE TRIGGER trg_payments_no_delete;
    ALTER TABLE public.commissions ENABLE TRIGGER trg_commissions_no_delete;
    ALTER TABLE public.activity_logs ENABLE TRIGGER trg_activity_logs_immutable;
  ELSE
    ALTER TABLE public.payments DISABLE TRIGGER trg_payments_no_delete;
    ALTER TABLE public.commissions DISABLE TRIGGER trg_commissions_no_delete;
    ALTER TABLE public.activity_logs DISABLE TRIGGER trg_activity_logs_immutable;

    DELETE FROM public.organizations WHERE is_demo = true;
    GET DIAGNOSTICS v_deleted_orgs = ROW_COUNT;

    ALTER TABLE public.payments ENABLE TRIGGER trg_payments_no_delete;
    ALTER TABLE public.commissions ENABLE TRIGGER trg_commissions_no_delete;
    ALTER TABLE public.activity_logs ENABLE TRIGGER trg_activity_logs_immutable;
  END IF;

  RETURN jsonb_build_object('deleted_demo_organizations', v_deleted_orgs);
END;
$$;


-- === supabase/migrations/20261201000003_rls_and_storage.sql ===
-- AdmitFlow Row Level Security (RLS) & Private Storage Policies

-- Helper functions (SECURITY DEFINER to prevent recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.auth_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.is_main_consultant()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.auth_role() IN ('main_consultant', 'head'), false);
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF public.is_main_consultant() THEN
    RETURN true;
  END IF;

  IF public.auth_org_id() IS NULL THEN
    RETURN false;
  END IF;

  EXECUTE format(
    'SELECT COALESCE(%I, false) FROM public.user_permissions WHERE user_id = $1',
    p_perm
  ) INTO v_allowed USING auth.uid();

  RETURN COALESCE(v_allowed, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_user(p_target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.auth_org_id() IS NOT NULL
    AND (
      p_target_user_id = auth.uid()
      OR (
        public.is_main_consultant()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = p_target_user_id AND p.organization_id = public.auth_org_id()
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.user_hierarchy uh
        WHERE uh.user_id = p_target_user_id
          AND uh.organization_id = public.auth_org_id()
          AND auth.uid() = ANY(uh.path)
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.organization_id = public.auth_org_id()
      AND (
        public.is_main_consultant()
        OR s.assigned_agent_id = auth.uid()
        OR s.assigned_head_id = auth.uid()
        OR s.owner_user_id = auth.uid()
        OR s.original_referral_user_id = auth.uid()
        OR public.can_access_user(s.assigned_agent_id)
        OR public.can_access_user(s.owner_user_id)
      )
  );
$$;

-- Enable RLS on all 20 tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_hierarchy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hierarchy_history ENABLE ROW LEVEL SECURITY;

-- 1. organizations
CREATE POLICY org_select ON public.organizations FOR SELECT
  USING (id = public.auth_org_id());
CREATE POLICY org_update ON public.organizations FOR UPDATE
  USING (id = public.auth_org_id() AND public.is_main_consultant())
  WITH CHECK (id = public.auth_org_id() AND public.is_main_consultant());

-- 2. profiles
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.can_access_user(id) OR id = auth.uid()));
CREATE POLICY profiles_insert ON public.profiles FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_create_subordinates')));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR id = auth.uid() OR (public.has_permission('can_create_subordinates') AND public.can_access_user(id))))
  WITH CHECK (organization_id = public.auth_org_id());

-- 3. user_hierarchy
CREATE POLICY hierarchy_select ON public.user_hierarchy FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.can_access_user(user_id)));
CREATE POLICY hierarchy_insert ON public.user_hierarchy FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_create_subordinates')));
CREATE POLICY hierarchy_update ON public.user_hierarchy FOR UPDATE
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_reassign_users')))
  WITH CHECK (organization_id = public.auth_org_id());

-- 4. user_permissions
CREATE POLICY permissions_select ON public.user_permissions FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR user_id = auth.uid()));
CREATE POLICY permissions_all_consultant ON public.user_permissions FOR ALL
  USING (organization_id = public.auth_org_id() AND public.is_main_consultant())
  WITH CHECK (organization_id = public.auth_org_id() AND public.is_main_consultant());

-- 5. students
CREATE POLICY students_select ON public.students FOR SELECT
  USING (public.can_access_student(id));
CREATE POLICY students_insert ON public.students FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND created_by = auth.uid());
CREATE POLICY students_update ON public.students FOR UPDATE
  USING (public.can_access_student(id))
  WITH CHECK (organization_id = public.auth_org_id());

-- 6. student_documents
CREATE POLICY documents_select ON public.student_documents FOR SELECT
  USING (organization_id = public.auth_org_id() AND public.can_access_student(student_id));
CREATE POLICY documents_insert ON public.student_documents FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND public.can_access_student(student_id) AND uploaded_by = auth.uid());
CREATE POLICY documents_update ON public.student_documents FOR UPDATE
  USING (organization_id = public.auth_org_id() AND public.can_access_student(student_id) AND (public.is_main_consultant() OR public.has_permission('can_verify_documents') OR uploaded_by = auth.uid()))
  WITH CHECK (organization_id = public.auth_org_id());
CREATE POLICY documents_delete ON public.student_documents FOR DELETE
  USING (organization_id = public.auth_org_id() AND public.can_access_student(student_id) AND (public.is_main_consultant() OR public.has_permission('can_delete_documents')));

-- 7. colleges
CREATE POLICY colleges_select ON public.colleges FOR SELECT
  USING (organization_id = public.auth_org_id());
CREATE POLICY colleges_write ON public.colleges FOR ALL
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_colleges')))
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_colleges')));

-- 8. courses
CREATE POLICY courses_select ON public.courses FOR SELECT
  USING (organization_id = public.auth_org_id());
CREATE POLICY courses_write ON public.courses FOR ALL
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_courses')))
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_courses')));

-- 9. admissions
CREATE POLICY admissions_select ON public.admissions FOR SELECT
  USING (organization_id = public.auth_org_id() AND public.can_access_student(student_id));
CREATE POLICY admissions_insert ON public.admissions FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND public.can_access_student(student_id) AND created_by = auth.uid());
CREATE POLICY admissions_update ON public.admissions FOR UPDATE
  USING (organization_id = public.auth_org_id() AND public.can_access_student(student_id))
  WITH CHECK (organization_id = public.auth_org_id());

-- 10. payments (no deletes; restricted updates/verifications)
CREATE POLICY payments_select ON public.payments FOR SELECT
  USING (
    organization_id = public.auth_org_id()
    AND (
      public.is_main_consultant()
      OR collected_by = auth.uid()
      OR (public.has_permission('can_view_team_financials') AND public.can_access_student(student_id))
      OR public.can_access_student(student_id)
    )
  );
CREATE POLICY payments_insert ON public.payments FOR INSERT
  WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.can_access_student(student_id)
    AND (public.is_main_consultant() OR public.has_permission('can_record_payments'))
  );
CREATE POLICY payments_update ON public.payments FOR UPDATE
  USING (
    organization_id = public.auth_org_id()
    AND (public.is_main_consultant() OR public.has_permission('can_verify_payments'))
  )
  WITH CHECK (organization_id = public.auth_org_id());

-- 11. commission_rules
CREATE POLICY commission_rules_select ON public.commission_rules FOR SELECT
  USING (organization_id = public.auth_org_id());
CREATE POLICY commission_rules_write ON public.commission_rules FOR ALL
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_commissions')))
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_commissions')));

-- 12. commissions
CREATE POLICY commissions_select ON public.commissions FOR SELECT
  USING (
    organization_id = public.auth_org_id()
    AND (
      public.is_main_consultant()
      OR beneficiary_user_id = auth.uid()
      OR (public.has_permission('can_view_team_financials') AND public.can_access_user(beneficiary_user_id))
    )
  );
CREATE POLICY commissions_insert ON public.commissions FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_commissions')));
CREATE POLICY commissions_update ON public.commissions FOR UPDATE
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_approve_commissions') OR public.has_permission('can_pay_commissions')))
  WITH CHECK (organization_id = public.auth_org_id());

-- 13. expenses
CREATE POLICY expenses_select ON public.expenses FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_expenses') OR created_by = auth.uid()));
CREATE POLICY expenses_insert ON public.expenses FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_manage_expenses')) AND created_by = auth.uid());
CREATE POLICY expenses_update ON public.expenses FOR UPDATE
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_approve_expenses')))
  WITH CHECK (organization_id = public.auth_org_id());

-- 14. notifications
CREATE POLICY notifications_select ON public.notifications FOR SELECT
  USING (organization_id = public.auth_org_id() AND user_id = auth.uid());
CREATE POLICY notifications_update ON public.notifications FOR UPDATE
  USING (organization_id = public.auth_org_id() AND user_id = auth.uid())
  WITH CHECK (organization_id = public.auth_org_id() AND user_id = auth.uid());
CREATE POLICY notifications_insert ON public.notifications FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id());

-- 15. payment_reminders
CREATE POLICY reminders_select ON public.payment_reminders FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR auth.uid() = ANY(notified_user_ids) OR public.can_access_student(student_id)));
CREATE POLICY reminders_write ON public.payment_reminders FOR ALL
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_verify_payments')))
  WITH CHECK (organization_id = public.auth_org_id());

-- 16. activity_logs (read-only for authorized users; inserts allowed for org actions; no updates/deletes)
CREATE POLICY activity_logs_select ON public.activity_logs FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_view_activity_logs') OR user_id = auth.uid()));
CREATE POLICY activity_logs_insert ON public.activity_logs FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id());

-- 17. import_jobs
CREATE POLICY import_jobs_select ON public.import_jobs FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR uploaded_by = auth.uid()));
CREATE POLICY import_jobs_insert ON public.import_jobs FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_import_excel')) AND uploaded_by = auth.uid());

-- 18. payment_gateway_transactions
CREATE POLICY pgw_tx_select ON public.payment_gateway_transactions FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.can_access_student(student_id)));
CREATE POLICY pgw_tx_insert ON public.payment_gateway_transactions FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND public.can_access_student(student_id));
CREATE POLICY pgw_tx_update ON public.payment_gateway_transactions FOR UPDATE
  USING (organization_id = public.auth_org_id() AND public.is_main_consultant())
  WITH CHECK (organization_id = public.auth_org_id());

-- 19. payment_refunds
CREATE POLICY payment_refunds_select ON public.payment_refunds FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_verify_payments')));
CREATE POLICY payment_refunds_insert ON public.payment_refunds FOR INSERT
  WITH CHECK (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.has_permission('can_reverse_payments')));

-- 20. hierarchy_history
CREATE POLICY hierarchy_history_select ON public.hierarchy_history FOR SELECT
  USING (organization_id = public.auth_org_id() AND (public.is_main_consultant() OR public.can_access_user(user_id)));

-- PRIVATE STORAGE BUCKETS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('student-documents', 'student-documents', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']),
  ('payment-proofs', 'payment-proofs', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']),
  ('expense-receipts', 'expense-receipts', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']),
  ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/jpg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Storage RLS policies: path convention {organization_id}/{entity_id}/{filename}
DO $$
BEGIN
  CREATE POLICY storage_student_docs_select ON storage.objects FOR SELECT
    USING (
      bucket_id = 'student-documents'
      AND (storage.foldername(name))[1] = public.auth_org_id()::text
      AND public.can_access_student(((storage.foldername(name))[2])::uuid)
    );

  CREATE POLICY storage_student_docs_insert ON storage.objects FOR INSERT
    WITH CHECK (
      bucket_id = 'student-documents'
      AND (storage.foldername(name))[1] = public.auth_org_id()::text
      AND public.can_access_student(((storage.foldername(name))[2])::uuid)
    );

  CREATE POLICY storage_student_docs_delete ON storage.objects FOR DELETE
    USING (
      bucket_id = 'student-documents'
      AND (storage.foldername(name))[1] = public.auth_org_id()::text
      AND (public.is_main_consultant() OR public.has_permission('can_delete_documents'))
    );

  CREATE POLICY storage_payment_proofs_select ON storage.objects FOR SELECT
    USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = public.auth_org_id()::text);
  CREATE POLICY storage_payment_proofs_insert ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = public.auth_org_id()::text);

  CREATE POLICY storage_expense_receipts_select ON storage.objects FOR SELECT
    USING (bucket_id = 'expense-receipts' AND (storage.foldername(name))[1] = public.auth_org_id()::text);
  CREATE POLICY storage_expense_receipts_insert ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'expense-receipts' AND (storage.foldername(name))[1] = public.auth_org_id()::text);

  CREATE POLICY storage_avatars_all ON storage.objects FOR ALL
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = public.auth_org_id()::text)
    WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = public.auth_org_id()::text);
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping storage.objects policies in SQL editor (buckets remain private and accessed via signed URLs).';
END $$;

-- Grant PostgREST schema/table/routine privileges (RLS still strictly enforces row-level isolation)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';


-- === supabase/seed.sql ===
-- AdmitFlow Strict Demo Dataset (Section 24)
-- Exactly ONE connected sample record per module inside a single demo organization.
-- New real customer organizations NEVER receive demo records automatically.
-- To safely remove all demo data, run: SELECT public.fn_cleanup_demo_data('11111111-1111-4111-8111-111111111101');

BEGIN;

-- Fixed deterministic UUIDs for the single connected demo dataset
-- Org:       11111111-1111-4111-8111-111111111101
-- Consultant:22222222-2222-4222-8222-222222222201
-- Head:      22222222-2222-4222-8222-222222222202
-- Agent:     22222222-2222-4222-8222-222222222203
-- Sub-Agent: 22222222-2222-4222-8222-222222222204

INSERT INTO public.organizations (id, name, slug, email, phone, address, is_demo, is_active)
VALUES (
  '11111111-1111-4111-8111-111111111101',
  'Demo Consultancy',
  'demo-consultancy',
  'demo-consultant@admitflow.example',
  '+919000000001',
  '100 Demo Avenue, Education Hub, Bengaluru, Karnataka 560001',
  true,
  true
)
ON CONFLICT (id) DO NOTHING;

-- Demo Auth Users (Supabase Auth, encrypted bcrypt password via pgcrypto; demo password: DemoUser@2026)
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
VALUES
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222201',
    'authenticated', 'authenticated',
    'demo-consultant@admitflow.example',
    extensions.crypt('DemoUser@2026', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Demo Consultant"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222202',
    'authenticated', 'authenticated',
    'demo-head@admitflow.example',
    extensions.crypt('DemoUser@2026', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Demo Head"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222203',
    'authenticated', 'authenticated',
    'demo-agent@admitflow.example',
    extensions.crypt('DemoUser@2026', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Demo Agent"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222204',
    'authenticated', 'authenticated',
    'demo-subagent@admitflow.example',
    extensions.crypt('DemoUser@2026', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Demo Sub-Agent"}'::jsonb,
    now(), now(), '', '', '', ''
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
VALUES
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222201', '{"sub":"22222222-2222-4222-8222-222222222201","email":"demo-consultant@admitflow.example"}'::jsonb, 'email', now(), now(), now()),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222202', '{"sub":"22222222-2222-4222-8222-222222222202","email":"demo-head@admitflow.example"}'::jsonb, 'email', now(), now(), now()),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222203', '{"sub":"22222222-2222-4222-8222-222222222203","email":"demo-agent@admitflow.example"}'::jsonb, 'email', now(), now(), now()),
  ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222204', '{"sub":"22222222-2222-4222-8222-222222222204","email":"demo-subagent@admitflow.example"}'::jsonb, 'email', now(), now(), now())
ON CONFLICT (id) DO NOTHING;

-- Profiles: 1 Consultant, 1 Head, 1 Agent, 1 Sub-Agent
INSERT INTO public.profiles (id, organization_id, user_code, username, email, full_name, phone, role, is_active, created_by)
VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'CON-0001', 'demo_consultant', 'demo-consultant@admitflow.example', 'Demo Consultant', '+919000000001', 'main_consultant', true, NULL),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111101', 'HEAD-0001', 'demo_head', 'demo-head@admitflow.example', 'Demo Head', '+919000000002', 'head', true, '22222222-2222-4222-8222-222222222201'),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111101', 'AGT-0001', 'demo_agent', 'demo-agent@admitflow.example', 'Demo Agent', '+919000000003', 'admission_agent', true, '22222222-2222-4222-8222-222222222202'),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111101', 'SUB-0001', 'demo_subagent', 'demo-subagent@admitflow.example', 'Demo Sub-Agent', '+919000000004', 'sub_agent', true, '22222222-2222-4222-8222-222222222203')
ON CONFLICT (id) DO NOTHING;

-- Hierarchy chain: Consultant -> Head -> Agent -> Sub-Agent
INSERT INTO public.user_hierarchy (organization_id, user_id, parent_id, root_consultant_id)
VALUES
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201', NULL, '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222201')
ON CONFLICT (user_id) DO NOTHING;

-- Permissions for the 4 demo users
INSERT INTO public.user_permissions (
  organization_id, user_id, can_create_subordinates, can_reassign_users,
  can_manage_colleges, can_manage_courses, can_view_team_financials,
  can_record_payments, can_verify_payments, can_reverse_payments,
  can_manage_commissions, can_approve_commissions, can_pay_commissions,
  can_manage_expenses, can_approve_expenses, can_verify_documents,
  can_delete_documents, can_import_excel, can_export_reports,
  can_manage_gateway, can_view_activity_logs
)
VALUES
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201', true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222202', true, false, false, false, true, true, false, false, false, false, false, false, false, true, false, true, true, false, false),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', true, false, false, false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222204', false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false)
ON CONFLICT (user_id) DO NOTHING;

-- 1 Demo College
INSERT INTO public.colleges (
  id, organization_id, name, code, address, district, state,
  contact_number, email, representative_name, admission_available, is_active, created_by
)
VALUES (
  '44444444-4444-4444-8444-444444444401',
  '11111111-1111-4111-8111-111111111101',
  'Demo College of Engineering & Management',
  'DEMO-COL-01',
  'Demo Campus Road, Knowledge City',
  'Bengaluru Urban',
  'Karnataka',
  '+919000000101',
  'admissions@democollege.example',
  'Demo Representative',
  true,
  true,
  '22222222-2222-4222-8222-222222222201'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Course (Fee: ₹35,000 = 3,500,000 paise)
INSERT INTO public.courses (
  id, organization_id, college_id, name, department, duration, eligibility,
  course_fee_paise, academic_year, available_seats, admission_type, is_active, created_by
)
VALUES (
  '55555555-5555-4555-8555-555555555501',
  '11111111-1111-4111-8111-111111111101',
  '44444444-4444-4444-8444-444444444401',
  'B.Tech Computer Science',
  'Computer Science & Engineering',
  '4 Years',
  '10+2 with Physics, Chemistry, Mathematics (Min 50%)',
  3500000,
  '2026-2027',
  60,
  'management',
  true,
  '22222222-2222-4222-8222-222222222201'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Student
INSERT INTO public.students (
  id, organization_id, student_code, full_name, date_of_birth, gender,
  mobile, whatsapp_number, email, parent_name, parent_contact,
  address, district, state, pin_code,
  tenth_marks, twelfth_marks, education_board, passing_year, previous_qualification,
  original_referral_user_id, assigned_agent_id, assigned_head_id, main_consultant_id, owner_user_id,
  referral_source, created_by
)
VALUES (
  '66666666-6666-4666-8666-666666666601',
  '11111111-1111-4111-8111-111111111101',
  'STU-2026-0001',
  'Demo Student',
  '2007-05-15',
  'male',
  '+919000000201',
  '+919000000201',
  'demo-student@admitflow.example',
  'Demo Parent',
  '+919000000202',
  '42 Demo Street, Indiranagar',
  'Bengaluru Urban',
  'Karnataka',
  '560038',
  '92%',
  '89%',
  'CBSE',
  2026,
  '12th Standard (Science)',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222203',
  'Direct Agent Referral',
  '22222222-2222-4222-8222-222222222203'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Admission: Total ₹35,000 (3500000 paise), Due Date 10 Dec 2026
INSERT INTO public.admissions (
  id, organization_id, admission_code, student_id, college_id, course_id,
  admission_type, academic_year, application_date, confirmation_date,
  application_ref_number, status, total_amount_paise, payment_due_date,
  assigned_agent_id, assigned_head_id, notes, created_by
)
VALUES (
  '77777777-7777-4777-8777-777777777701',
  '11111111-1111-4111-8111-111111111101',
  'ADM-2026-0001',
  '66666666-6666-4666-8666-666666666601',
  '44444444-4444-4444-8444-444444444401',
  '55555555-5555-4555-8555-555555555501',
  'management',
  '2026-2027',
  '2026-11-15',
  '2026-11-20',
  'APP-DEMO-2026-001',
  'payment_pending',
  3500000,
  '2026-12-10',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222202',
  'Demo admission record with partial payment received (₹20,000 of ₹35,000)',
  '22222222-2222-4222-8222-222222222203'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Payment: ₹20,000 (2000000 paise) verified -> pending automatically becomes ₹15,000 (1500000 paise)
INSERT INTO public.payments (
  id, organization_id, payment_code, student_id, admission_id,
  amount_paise, payment_date, payment_method, transaction_reference,
  collected_by, verification_status, verified_by, verified_at, remarks
)
VALUES (
  '88888888-8888-4888-8888-888888888801',
  '11111111-1111-4111-8111-111111111101',
  'PAY-2026-0001',
  '66666666-6666-4666-8666-666666666601',
  '77777777-7777-4777-8777-777777777701',
  2000000,
  '2026-11-22T10:30:00Z',
  'upi',
  'UTR-DEMO-20261122-001',
  '22222222-2222-4222-8222-222222222203',
  'verified',
  '22222222-2222-4222-8222-222222222201',
  '2026-11-22T11:00:00Z',
  'First installment received via UPI'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Commission Rule (Agent ₹5,000 + Head ₹2,000)
INSERT INTO public.commission_rules (
  id, organization_id, name, description, college_id, course_id,
  role_target, calculation_type, head_fixed_paise, agent_fixed_paise,
  sub_agent_fixed_paise, eligibility_trigger, priority, is_active, created_by
)
VALUES (
  '99999999-9999-4999-8999-999999999901',
  '11111111-1111-4111-8111-111111111101',
  'Standard Engineering Admission Rule',
  'Fixed commission rule: Agent ₹5,000 and Head ₹2,000 upon admission confirmation',
  '44444444-4444-4444-8444-444444444401',
  '55555555-5555-4555-8555-555555555501',
  'multi_level',
  'fixed',
  200000,
  500000,
  0,
  'admission_confirmed',
  10,
  true,
  '22222222-2222-4222-8222-222222222201'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Commission (₹5,000 for Demo Agent)
INSERT INTO public.commissions (
  id, organization_id, commission_code, admission_id, student_id, rule_id,
  rule_snapshot, beneficiary_user_id, beneficiary_role, level_depth,
  base_admission_amount_paise, commission_amount_paise, status, approved_by, approved_at, notes
)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
  '11111111-1111-4111-8111-111111111101',
  'COM-2026-0001',
  '77777777-7777-4777-8777-777777777701',
  '66666666-6666-4666-8666-666666666601',
  '99999999-9999-4999-8999-999999999901',
  '{"rule_name":"Standard Engineering Admission Rule","calculation_type":"fixed","agent_fixed_paise":500000}'::jsonb,
  '22222222-2222-4222-8222-222222222203',
  'admission_agent',
  2,
  3500000,
  500000,
  'approved',
  '22222222-2222-4222-8222-222222222201',
  '2026-11-23T09:00:00Z',
  'Demo Agent commission on Demo Student admission'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Expense (₹1,500 = 150000 paise)
INSERT INTO public.expenses (
  id, organization_id, expense_code, category, amount_paise, expense_date,
  description, created_by, approved_by, approved_at, approval_status
)
VALUES (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
  '11111111-1111-4111-8111-111111111101',
  'EXP-2026-0001',
  'Counseling & Outreach',
  150000,
  '2026-11-25',
  'Demo college prospectus & admission counseling materials',
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222201',
  '2026-11-25T14:00:00Z',
  'approved'
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Notification
INSERT INTO public.notifications (
  id, organization_id, user_id, type, title, message,
  entity_type, entity_id, action_url, is_read
)
VALUES (
  'cccccccc-cccc-4ccc-8ccc-cccccccccc01',
  '11111111-1111-4111-8111-111111111101',
  '22222222-2222-4222-8222-222222222201',
  'payment_received',
  'Partial Payment Received — Demo Student',
  '₹20,000 received for ADM-2026-0001. Pending balance: ₹15,000 due on 10 Dec 2026.',
  'admission',
  '77777777-7777-4777-8777-777777777701',
  '/admissions/77777777-7777-4777-8777-777777777701',
  false
)
ON CONFLICT (id) DO NOTHING;

-- 1 Demo Payment Reminder
INSERT INTO public.payment_reminders (
  id, organization_id, admission_id, student_id, event_type, scheduled_for,
  pending_amount_paise, status, notified_user_ids, dedupe_key, message
)
VALUES (
  'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
  '11111111-1111-4111-8111-111111111101',
  '77777777-7777-4777-8777-777777777701',
  '66666666-6666-4666-8666-666666666601',
  'due_in_advance',
  '2026-12-03',
  1500000,
  'scheduled',
  ARRAY[
    '22222222-2222-4222-8222-222222222203'::uuid,
    '22222222-2222-4222-8222-222222222202'::uuid,
    '22222222-2222-4222-8222-222222222201'::uuid
  ],
  'demo-reminder-adm-2026-0001-due-in-advance',
  'Demo Student (ADM-2026-0001): Total ₹35,000 | Received ₹20,000 | Pending ₹15,000 | Due Date: 10 December 2026'
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
