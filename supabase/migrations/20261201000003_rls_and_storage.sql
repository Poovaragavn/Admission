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
