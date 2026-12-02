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
