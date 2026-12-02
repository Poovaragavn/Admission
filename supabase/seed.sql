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
