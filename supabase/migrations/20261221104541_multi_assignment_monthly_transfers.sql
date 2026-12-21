-- Multi-assignment foundation
--
-- A user account remains one auth/users row. Every organisational position is a
-- stable assignment group with dated versions. This lets a person hold two
-- group-leader/supervisor/general-supervisor positions in one branch while
-- preserving the hierarchy and ownership at any reporting month.

BEGIN;

ALTER TABLE public.user_branch_roles
  ADD COLUMN IF NOT EXISTS assignment_group_id uuid DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS assignment_name text,
  ADD COLUMN IF NOT EXISTS valid_from_month date NOT NULL DEFAULT DATE '2000-01-01',
  ADD COLUMN IF NOT EXISTS valid_to_month date,
  ADD COLUMN IF NOT EXISTS manager_assignment_group_id uuid;

-- Existing rows are the first version of their own assignment. The update is
-- intentionally idempotent so this migration is safe to replay in a restored DB.
UPDATE public.user_branch_roles
SET assignment_group_id = COALESCE(assignment_group_id, id),
    assignment_name = COALESCE(NULLIF(btrim(assignment_name), ''), role::text),
    valid_from_month = COALESCE(valid_from_month, DATE '2000-01-01')
WHERE assignment_group_id IS NULL
   OR assignment_name IS NULL
   OR valid_from_month IS NULL;

-- The old one-position-per-branch constraint is incompatible with the feature.
ALTER TABLE public.user_branch_roles
  DROP CONSTRAINT IF EXISTS user_branch_roles_user_id_branch_id_key;

CREATE INDEX IF NOT EXISTS idx_ubr_assignment_group
  ON public.user_branch_roles(assignment_group_id, valid_from_month, valid_to_month);
CREATE INDEX IF NOT EXISTS idx_ubr_manager_assignment_group
  ON public.user_branch_roles(manager_assignment_group_id, branch_id, valid_from_month);
CREATE INDEX IF NOT EXISTS idx_ubr_active_lookup
  ON public.user_branch_roles(user_id, branch_id, valid_from_month, valid_to_month);

-- Backfill the stable parent assignment identity for the current rows.
UPDATE public.user_branch_roles child
SET manager_assignment_group_id = parent.assignment_group_id
FROM public.user_branch_roles parent
WHERE child.manager_assignment_group_id IS NULL
  AND child.manager_id = parent.user_id
  AND child.branch_id = parent.branch_id
  AND parent.valid_from_month <= child.valid_from_month
  AND (parent.valid_to_month IS NULL OR parent.valid_to_month > child.valid_from_month)
  AND parent.is_primary = true;

-- Agents are intentionally single-position users. Historical versions are
-- allowed, but two overlapping active versions are rejected.
CREATE OR REPLACE FUNCTION public.enforce_single_active_agent_assignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_overlap boolean;
BEGIN
  IF NEW.role NOT IN ('agent'::user_role, 'premium_agent'::user_role) THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_branch_roles r
    WHERE r.user_id = NEW.user_id
      AND r.id <> NEW.id
      AND r.role IN ('agent'::user_role, 'premium_agent'::user_role)
      AND r.valid_from_month < COALESCE(NEW.valid_to_month, DATE '9999-12-01')
      AND COALESCE(r.valid_to_month, DATE '9999-12-01') > NEW.valid_from_month
  ) INTO v_overlap;

  IF v_overlap THEN
    RAISE EXCEPTION 'الوكيل لا يمكن أن يكون له أكثر من وضع وظيفي أو مدير في نفس الفترة';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_single_branch_for_agents ON public.user_branch_roles;
DROP TRIGGER IF EXISTS trg_enforce_single_active_agent_assignment ON public.user_branch_roles;
CREATE TRIGGER trg_enforce_single_active_agent_assignment
  BEFORE INSERT OR UPDATE OF user_id, role, valid_from_month, valid_to_month
  ON public.user_branch_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_single_active_agent_assignment();

CREATE OR REPLACE FUNCTION public.assignment_is_active(
  p_assignment_group_id uuid,
  p_month date
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_branch_roles r
    WHERE r.assignment_group_id = p_assignment_group_id
      AND r.valid_from_month <= date_trunc('month', p_month)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', p_month)::date)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_assignment_subtree(
  p_assignment_group_id uuid,
  p_as_of_month date DEFAULT date_trunc('month', CURRENT_DATE)::date
) RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE active_nodes AS (
    SELECT r.assignment_group_id, r.user_id, r.manager_assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.assignment_group_id = p_assignment_group_id
      AND r.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', p_as_of_month)::date)
    UNION ALL
    SELECT child.assignment_group_id, child.user_id, child.manager_assignment_group_id
    FROM public.user_branch_roles child
    JOIN active_nodes parent
      ON child.manager_assignment_group_id = parent.assignment_group_id
    WHERE child.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (child.valid_to_month IS NULL OR child.valid_to_month > date_trunc('month', p_as_of_month)::date)
  )
  SELECT COALESCE(array_agg(DISTINCT user_id), ARRAY[]::uuid[])
  FROM active_nodes;
$$;

CREATE OR REPLACE FUNCTION public.transfer_user_assignment(
  p_assignment_group_id uuid,
  p_new_manager_id uuid,
  p_effective_month date
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month date := date_trunc('month', p_effective_month)::date;
  v_current public.user_branch_roles;
  v_manager public.user_branch_roles;
  v_new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول قبل نقل التبعية';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role IN ('super_admin', 'development_manager')
  ) THEN
    RAISE EXCEPTION 'ليس لديك صلاحية نقل التبعية';
  END IF;

  SELECT * INTO v_current
  FROM public.user_branch_roles r
  WHERE r.assignment_group_id = p_assignment_group_id
    AND r.valid_from_month < v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ORDER BY r.valid_from_month DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الوضع الوظيفي غير موجود أو غير فعال في الشهر المحدد';
  END IF;

  SELECT * INTO v_manager
  FROM public.user_branch_roles r
  WHERE r.user_id = p_new_manager_id
    AND r.branch_id = v_current.branch_id
    AND r.valid_from_month <= v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
    AND public.get_role_level(r.role) < public.get_role_level(v_current.role)
  ORDER BY r.valid_from_month DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'المدير الجديد غير صالح أو ليس في نفس الفرع أو درجته الوظيفية غير مناسبة';
  END IF;

  UPDATE public.user_branch_roles
  SET valid_to_month = v_month, updated_at = now()
  WHERE id = v_current.id;

  INSERT INTO public.user_branch_roles (
    user_id, branch_id, role, manager_id, manager_assignment_group_id,
    is_primary, assignment_group_id, assignment_name, valid_from_month
  ) VALUES (
    v_current.user_id, v_current.branch_id, v_current.role, p_new_manager_id,
    v_manager.assignment_group_id, false, v_current.assignment_group_id,
    v_current.assignment_name, v_month
  )
  RETURNING id INTO v_new_id;

  PERFORM public.log_activity(
    'user_transfer'::public.action_type,
    'user_assignment',
    v_new_id,
    jsonb_build_object(
      'assignment_group_id', p_assignment_group_id,
      'old_manager_id', v_current.manager_id,
      'new_manager_id', p_new_manager_id,
      'effective_month', v_month
    ),
    jsonb_build_object('assignment_group_id', p_assignment_group_id)
  );

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assignment_is_active(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_assignment_subtree(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transfer_user_assignment(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assignment_is_active(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_assignment_subtree(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_user_assignment(uuid, uuid, date) TO authenticated, service_role;

-- Stable ownership snapshots. Nullable during rollout so existing write paths
-- remain backward compatible until the assignment-aware UI is enabled.
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS assignment_group_id uuid;
ALTER TABLE public.policies
  ADD COLUMN IF NOT EXISTS assignment_group_id uuid;

CREATE INDEX IF NOT EXISTS idx_customers_assignment_group_id
  ON public.customers(assignment_group_id);
CREATE INDEX IF NOT EXISTS idx_policies_assignment_group_id
  ON public.policies(assignment_group_id);

UPDATE public.policies p
SET assignment_group_id = r.assignment_group_id
FROM public.user_branch_roles r
WHERE p.assignment_group_id IS NULL
  AND r.user_id = p.owner_id
  AND r.branch_id = p.branch_id
  AND r.is_primary = true
  AND r.valid_to_month IS NULL;

UPDATE public.customers c
SET assignment_group_id = r.assignment_group_id
FROM public.user_branch_roles r
WHERE c.assignment_group_id IS NULL
  AND r.user_id = c.owner_id
  AND r.is_primary = true
  AND r.valid_to_month IS NULL;

COMMENT ON COLUMN public.user_branch_roles.assignment_group_id IS
  'Stable identity of one organisational position; multiple dated rows form its history.';
COMMENT ON COLUMN public.user_branch_roles.valid_from_month IS
  'Inclusive first calendar month in which this assignment version is active.';
COMMENT ON COLUMN public.user_branch_roles.valid_to_month IS
  'Exclusive first calendar month after this assignment version stops being active.';
COMMENT ON COLUMN public.customers.assignment_group_id IS
  'Assignment snapshot used for operational access and historical reporting.';
COMMENT ON COLUMN public.policies.assignment_group_id IS
  'Assignment snapshot used for operational access and historical reporting.';

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Interactive detail access is intentionally stricter than historical reports.
CREATE OR REPLACE FUNCTION public.can_open_assignment_record(
  p_assignment_group_id uuid,
  p_owner_id uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE active_nodes AS (
    SELECT r.assignment_group_id, r.user_id, r.manager_assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.user_id = auth.uid()
      AND r.valid_from_month <= date_trunc('month', CURRENT_DATE)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', CURRENT_DATE)::date)
    UNION ALL
    SELECT child.assignment_group_id, child.user_id, child.manager_assignment_group_id
    FROM public.user_branch_roles child
    JOIN active_nodes parent ON child.manager_assignment_group_id = parent.assignment_group_id
    WHERE child.valid_from_month <= date_trunc('month', CURRENT_DATE)::date
      AND (child.valid_to_month IS NULL OR child.valid_to_month > date_trunc('month', CURRENT_DATE)::date)
  )
  SELECT p_assignment_group_id IS NULL
      AND p_owner_id = ANY(public.get_user_subtree(auth.uid()))
      OR auth.uid() = p_owner_id
      OR EXISTS (SELECT 1 FROM active_nodes n WHERE n.assignment_group_id = p_assignment_group_id);
$$;

REVOKE ALL ON FUNCTION public.can_open_assignment_record(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_open_assignment_record(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_assignment_snapshot_on_customer()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.assignment_group_id IS NULL AND NEW.owner_id IS NOT NULL THEN
    SELECT r.assignment_group_id INTO NEW.assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.user_id = NEW.owner_id
      AND r.valid_from_month <= date_trunc('month', COALESCE(NEW.created_at::date, CURRENT_DATE))::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', COALESCE(NEW.created_at::date, CURRENT_DATE))::date)
    ORDER BY r.is_primary DESC, r.valid_from_month DESC LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_assignment_snapshot_on_policy()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.assignment_group_id IS NULL AND NEW.owner_id IS NOT NULL THEN
    SELECT r.assignment_group_id INTO NEW.assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.user_id = NEW.owner_id
      AND r.valid_from_month <= date_trunc('month', COALESCE(NEW.start_date, CURRENT_DATE))::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', COALESCE(NEW.start_date, CURRENT_DATE))::date)
    ORDER BY r.is_primary DESC, r.valid_from_month DESC LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customer_assignment_snapshot ON public.customers;
CREATE TRIGGER trg_customer_assignment_snapshot BEFORE INSERT ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.set_assignment_snapshot_on_customer();
DROP TRIGGER IF EXISTS trg_policy_assignment_snapshot ON public.policies;
CREATE TRIGGER trg_policy_assignment_snapshot BEFORE INSERT ON public.policies
FOR EACH ROW EXECUTE FUNCTION public.set_assignment_snapshot_on_policy();
