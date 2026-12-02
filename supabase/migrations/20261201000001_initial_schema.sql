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
