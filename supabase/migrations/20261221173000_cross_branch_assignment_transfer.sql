-- Cross-branch administrative transfer with month-effective assignment history.
-- The assignment_group_id remains stable; all active descendants receive a new
-- branch version from the operational month. Policies follow the new branch in
-- their current snapshot while historical branch ownership is read from the
-- dated user_branch_roles versions.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_user_subtree_branch_aware_at_month(
  p_user_id uuid,
  p_branch_id uuid,
  p_as_of_month date
) RETURNS uuid[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_result uuid[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_branch_id IS NULL THEN
    RETURN public.get_user_subtree(p_user_id);
  END IF;

  WITH RECURSIVE active_assignments AS (
    SELECT r.assignment_group_id, r.user_id, r.manager_assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.branch_id = p_branch_id
      AND r.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', p_as_of_month)::date)
  ),
  tree AS (
    SELECT a.assignment_group_id, a.user_id
    FROM active_assignments a
    WHERE a.user_id = p_user_id
    UNION
    SELECT child.assignment_group_id, child.user_id
    FROM active_assignments child
    JOIN tree parent ON child.manager_assignment_group_id = parent.assignment_group_id
  )
  SELECT COALESCE(array_agg(DISTINCT user_id), ARRAY[p_user_id]::uuid[])
  INTO v_result
  FROM tree;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_user_subtree_branch_aware_at_month(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_subtree_branch_aware_at_month(uuid, uuid, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_user_subtree_branch_aware(
  user_id uuid,
  branch_id uuid DEFAULT NULL
) RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN branch_id IS NULL THEN public.get_user_subtree(user_id)
    ELSE public.get_user_subtree_branch_aware_at_month(
      user_id, branch_id, date_trunc('month', CURRENT_DATE)::date
    )
  END;
$$;

-- Historical org-production reads must resolve both the caller and each
-- selected user's subtree against the month being reported.
CREATE OR REPLACE FUNCTION public.get_org_node_production_branch_aware(
  p_user_ids uuid[],
  p_month_start date,
  p_branch_id uuid DEFAULT NULL
) RETURNS TABLE(user_id uuid, production numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO public
AS $function$
DECLARE
  v_caller_subtree uuid[];
BEGIN
  v_caller_subtree := public.get_user_subtree_branch_aware_at_month(
    auth.uid(), p_branch_id, p_month_start
  );

  RETURN QUERY
  SELECT uid, COALESCE(SUM(pay.amount), 0)::numeric
  FROM unnest(p_user_ids) AS uid
  LEFT JOIN LATERAL (
    SELECT payment.amount
    FROM public.payments payment
    JOIN public.installments installment ON installment.id = payment.installment_id
    JOIN public.policies policy ON policy.id = installment.policy_id
    WHERE policy.owner_id = ANY(
      public.get_user_subtree_branch_aware_at_month(uid, p_branch_id, p_month_start)
    )
      AND payment.is_cancelled = false
      AND COALESCE(payment.closing_month, payment.payment_month) = p_month_start
  ) pay ON true
  WHERE uid = ANY(v_caller_subtree)
  GROUP BY uid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.transfer_assignment_subtree_to_branch(
  p_assignment_group_id uuid,
  p_new_branch_id uuid,
  p_new_manager_id uuid,
  p_new_manager_assignment_group_id uuid,
  p_effective_month date
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month date := date_trunc('month', p_effective_month)::date;
  v_current_month date := date_trunc('month', CURRENT_DATE)::date;
  v_root public.user_branch_roles;
  v_manager public.user_branch_roles;
  v_node record;
  v_row public.user_branch_roles;
  v_new_id uuid;
  v_root_new_id uuid;
  v_group_ids uuid[];
  v_cycle boolean := false;
  v_policy_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول قبل تنفيذ النقل الإداري';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role IN ('super_admin', 'development_manager')
  ) THEN
    RAISE EXCEPTION 'ليس لديك صلاحية تنفيذ النقل الإداري';
  END IF;

  IF v_month <> v_current_month THEN
    RAISE EXCEPTION 'النقل الإداري يتم من أول الشهر التشغيلي الحالي فقط';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches
    WHERE id = p_new_branch_id AND COALESCE(is_active, true) = true
  ) THEN
    RAISE EXCEPTION 'الفرع الجديد غير موجود أو غير نشط';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.users caller
    JOIN public.branches destination ON destination.id = p_new_branch_id
    WHERE caller.id = auth.uid()
      AND caller.role = 'development_manager'
      AND destination.is_headquarters = true
  ) THEN
    RAISE EXCEPTION 'لا يمكن لمدير التطوير نقل التكليفات إلى الفرع الرئيسي';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_assignment_group_id::text));

  SELECT * INTO v_root
  FROM public.user_branch_roles r
  WHERE r.assignment_group_id = p_assignment_group_id
    AND r.valid_from_month <= v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ORDER BY r.valid_from_month DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'التكليف غير موجود أو غير فعال في شهر النقل';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.users caller
    JOIN public.branches source_branch ON source_branch.id = v_root.branch_id
    WHERE caller.id = auth.uid()
      AND caller.role = 'development_manager'
      AND source_branch.is_headquarters = true
  ) THEN
    RAISE EXCEPTION 'لا يمكن لمدير التطوير نقل تكليفات الفرع الرئيسي';
  END IF;

  IF v_root.branch_id = p_new_branch_id
     AND v_root.manager_id IS NOT DISTINCT FROM p_new_manager_id
     AND v_root.manager_assignment_group_id IS NOT DISTINCT FROM p_new_manager_assignment_group_id THEN
    RAISE EXCEPTION 'التكليف موجود بالفعل تحت نفس الإدارة والفرع المحددين';
  END IF;

  IF p_new_manager_id IS NULL THEN
    IF p_new_manager_assignment_group_id IS NOT NULL THEN
      RAISE EXCEPTION 'لا يمكن تحديد تكليف مدير بدون تحديد المدير';
    END IF;
  ELSE
    IF p_new_manager_id = v_root.user_id THEN
      RAISE EXCEPTION 'لا يمكن أن يكون المستخدم مديرًا مباشرًا لنفسه';
    END IF;

    SELECT * INTO v_manager
    FROM public.user_branch_roles r
    WHERE r.user_id = p_new_manager_id
      AND r.assignment_group_id = p_new_manager_assignment_group_id
      AND r.branch_id = p_new_branch_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      AND public.get_role_level(r.role) < public.get_role_level(v_root.role)
    ORDER BY r.valid_from_month DESC
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'المدير الجديد يجب أن يكون له التكليف المحدد في الفرع الجديد ودرجة وظيفية أعلى';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT r.assignment_group_id, r.manager_assignment_group_id
      FROM public.user_branch_roles r
      WHERE r.assignment_group_id = p_new_manager_assignment_group_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      UNION
      SELECT parent.assignment_group_id, parent.manager_assignment_group_id
      FROM public.user_branch_roles parent
      JOIN ancestors child ON parent.assignment_group_id = child.manager_assignment_group_id
      WHERE parent.valid_from_month <= v_month
        AND (parent.valid_to_month IS NULL OR parent.valid_to_month > v_month)
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE assignment_group_id = p_assignment_group_id
    ) INTO v_cycle;

    IF v_cycle THEN
      RAISE EXCEPTION 'لا يمكن نقل المجموعة أسفل أحد أفرادها؛ سيؤدي ذلك إلى دورة إدارية';
    END IF;
  END IF;

  -- Freeze the exact active subtree before changing any version.
  WITH RECURSIVE subtree AS (
    SELECT r.assignment_group_id, r.user_id, r.manager_assignment_group_id, 0 AS depth
    FROM public.user_branch_roles r
    WHERE r.assignment_group_id = p_assignment_group_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
    UNION ALL
    SELECT child.assignment_group_id, child.user_id, child.manager_assignment_group_id, parent.depth + 1
    FROM public.user_branch_roles child
    JOIN subtree parent ON child.manager_assignment_group_id = parent.assignment_group_id
    WHERE child.valid_from_month <= v_month
      AND (child.valid_to_month IS NULL OR child.valid_to_month > v_month)
  )
  SELECT array_agg(DISTINCT assignment_group_id)
  INTO v_group_ids
  FROM subtree;

  IF COALESCE(cardinality(v_group_ids), 0) = 0 THEN
    RAISE EXCEPTION 'لم يتم العثور على المجموعة أو أفرادها التابعين';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_branch_roles future_assignment
    WHERE future_assignment.assignment_group_id = ANY(v_group_ids)
      AND future_assignment.valid_from_month > v_month
  ) OR EXISTS (
    WITH RECURSIVE future_descendants AS (
      SELECT future_assignment.assignment_group_id
      FROM public.user_branch_roles future_assignment
      WHERE future_assignment.manager_assignment_group_id = ANY(v_group_ids)
        AND future_assignment.valid_from_month > v_month
      UNION
      SELECT child.assignment_group_id
      FROM public.user_branch_roles child
      JOIN future_descendants parent ON child.manager_assignment_group_id = parent.assignment_group_id
      WHERE child.valid_from_month > v_month
    )
    SELECT 1 FROM future_descendants
  ) THEN
    RAISE EXCEPTION 'توجد تكليفات مستقبلية داخل المجموعة أو تابعة لها. راجعها أولاً حتى لا يتعارض النقل مع تغيير إداري مجدول.';
  END IF;

  -- Move the root first, then descendants. Stable assignment IDs keep all
  -- customers, policies, installments, payments and documents linked.
  FOR v_node IN
    WITH RECURSIVE subtree AS (
      SELECT r.assignment_group_id, r.user_id, r.manager_assignment_group_id, 0 AS depth
      FROM public.user_branch_roles r
      WHERE r.assignment_group_id = p_assignment_group_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      UNION ALL
      SELECT child.assignment_group_id, child.user_id, child.manager_assignment_group_id, parent.depth + 1
      FROM public.user_branch_roles child
      JOIN subtree parent ON child.manager_assignment_group_id = parent.assignment_group_id
      WHERE child.valid_from_month <= v_month
        AND (child.valid_to_month IS NULL OR child.valid_to_month > v_month)
    )
    SELECT assignment_group_id, user_id, min(depth) AS depth
    FROM subtree
    GROUP BY assignment_group_id, user_id
    ORDER BY min(depth), assignment_group_id
  LOOP
    SELECT * INTO v_row
    FROM public.user_branch_roles r
    WHERE r.assignment_group_id = v_node.assignment_group_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
    ORDER BY r.valid_from_month DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'تعذر العثور على تكليف نشط لأحد أفراد المجموعة أثناء النقل';
    END IF;

    IF v_node.assignment_group_id = p_assignment_group_id THEN
      IF v_row.valid_from_month = v_month THEN
        UPDATE public.user_branch_roles
        SET branch_id = p_new_branch_id,
            manager_id = p_new_manager_id,
            manager_assignment_group_id = p_new_manager_assignment_group_id,
            updated_at = now()
        WHERE id = v_row.id
        RETURNING id INTO v_new_id;
      ELSE
        UPDATE public.user_branch_roles
        SET valid_to_month = v_month, updated_at = now()
        WHERE id = v_row.id;

        INSERT INTO public.user_branch_roles (
          user_id, branch_id, role, manager_id, manager_assignment_group_id,
          is_primary, assignment_group_id, assignment_name, valid_from_month, valid_to_month, target
        ) VALUES (
          v_row.user_id, p_new_branch_id, v_row.role, p_new_manager_id,
          p_new_manager_assignment_group_id, v_row.is_primary,
          v_row.assignment_group_id, v_row.assignment_name, v_month, v_row.valid_to_month, v_row.target
        )
        RETURNING id INTO v_new_id;
      END IF;
      v_root_new_id := v_new_id;
    ELSE
      IF v_row.valid_from_month = v_month THEN
        UPDATE public.user_branch_roles
        SET branch_id = p_new_branch_id, updated_at = now()
        WHERE id = v_row.id
        RETURNING id INTO v_new_id;
      ELSE
        UPDATE public.user_branch_roles
        SET valid_to_month = v_month, updated_at = now()
        WHERE id = v_row.id;

        INSERT INTO public.user_branch_roles (
          user_id, branch_id, role, manager_id, manager_assignment_group_id,
          is_primary, assignment_group_id, assignment_name, valid_from_month, valid_to_month, target
        ) VALUES (
          v_row.user_id, p_new_branch_id, v_row.role, v_row.manager_id,
          v_row.manager_assignment_group_id, v_row.is_primary,
          v_row.assignment_group_id, v_row.assignment_name, v_month, v_row.valid_to_month, v_row.target
        )
        RETURNING id INTO v_new_id;
      END IF;
    END IF;
  END LOOP;

  -- Keep the legacy profile manager aligned for a primary root assignment.
  -- Re-apply the exact selected assignment after the users trigger runs, so
  -- multiple assignments held by the destination manager cannot be guessed.
  IF v_root.is_primary THEN
    UPDATE public.users SET manager_id = p_new_manager_id WHERE id = v_root.user_id;
    UPDATE public.user_branch_roles
    SET manager_id = p_new_manager_id,
        manager_assignment_group_id = p_new_manager_assignment_group_id,
        updated_at = now()
    WHERE assignment_group_id = p_assignment_group_id
      AND valid_from_month <= v_month
      AND (valid_to_month IS NULL OR valid_to_month > v_month)
      AND is_primary = true;
  END IF;

  -- Current policy branch follows the moved assignment subtree. Historical
  -- branch ownership remains available from dated user_branch_roles versions.
  UPDATE public.policies
  SET branch_id = p_new_branch_id
  WHERE assignment_group_id = ANY(v_group_ids)
    AND branch_id IS DISTINCT FROM p_new_branch_id;
  GET DIAGNOSTICS v_policy_count = ROW_COUNT;

  -- customer_followup_status is a view over policies; its branch_id follows the
  -- updated policy.branch_id automatically, without rewriting follow-up records.

  PERFORM public.log_activity(
    'user_transfer'::public.action_type,
    'user_assignment',
    v_root_new_id,
    jsonb_build_object(
      'assignment_group_id', p_assignment_group_id,
      'old_branch_id', v_root.branch_id,
      'new_branch_id', p_new_branch_id,
      'old_manager_id', v_root.manager_id,
      'new_manager_id', p_new_manager_id,
      'new_manager_assignment_group_id', p_new_manager_assignment_group_id,
      'effective_month', v_month,
      'moved_assignment_group_ids', v_group_ids,
      'moved_policy_count', v_policy_count,
      'history_preserved', true,
      'financial_records_rewritten', false
    ),
    jsonb_build_object('assignment_group_id', p_assignment_group_id)
  );

  RETURN v_root_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_assignment_subtree_to_branch(uuid, uuid, uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_assignment_subtree_to_branch(uuid, uuid, uuid, uuid, date) TO authenticated, service_role;

-- Collection branch scoping must use the assignment version active in the
-- selected accounting month, not the mutable current policies.branch_id.
CREATE OR REPLACE FUNCTION public.get_collection_page(
  p_filter text,
  p_sub_type text,
  p_page integer,
  p_search text,
  p_branch_id uuid,
  p_owner_id uuid,
  p_month date
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_month date := date_trunc('month', p_month)::date;
  v_owners uuid[];
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_filter NOT IN ('month','overdue','paid') OR p_filter IS NULL
     OR p_sub_type NOT IN ('all','new','periodic') OR p_sub_type IS NULL
     OR p_page IS NULL OR p_page < 1 OR p_month IS NULL THEN
    RAISE EXCEPTION 'Invalid collection filters';
  END IF;

  IF p_owner_id IS NOT NULL THEN
    v_owners := CASE WHEN p_branch_id IS NULL
      THEN public.get_user_subtree(p_owner_id)
      ELSE public.get_user_subtree_branch_aware_at_month(p_owner_id, p_branch_id, v_month)
    END;
  END IF;

  WITH matched AS MATERIALIZED (
    SELECT i.id, i.policy_id, i.due_date,
      CASE WHEN p.policy_type = 'protection_investment'
        AND p.customer_id IS NOT NULL AND p.owner_id IS NOT NULL AND p.start_date IS NOT NULL
        THEN 'group:' || p.customer_id || ':' || p.owner_id || ':' || p.start_date || ':' || i.due_date
        ELSE 'single:' || i.id END AS group_key
    FROM public.installments i
    JOIN public.policies p ON p.id = i.policy_id
    LEFT JOIN public.customers c ON c.id = p.customer_id
    LEFT JOIN public.users u ON u.id = p.owner_id
    WHERE p.status <> 'cancelled'
      AND (p_branch_id IS NULL OR EXISTS (
        SELECT 1 FROM public.user_branch_roles branch_assignment
        WHERE branch_assignment.assignment_group_id = p.assignment_group_id
          AND branch_assignment.branch_id = p_branch_id
          AND branch_assignment.valid_from_month <= v_month
          AND (branch_assignment.valid_to_month IS NULL OR branch_assignment.valid_to_month > v_month)
      ))
      AND (p_owner_id IS NULL OR p.owner_id = ANY(v_owners))
      AND (p_sub_type = 'all' OR i.is_first = (p_sub_type = 'new'))
      AND (coalesce(trim(p_search), '') = ''
        OR p.policy_number ILIKE '%' || trim(p_search) || '%'
        OR c.name ILIKE '%' || trim(p_search) || '%'
        OR c.phone ILIKE '%' || trim(p_search) || '%'
        OR c.national_id ILIKE '%' || trim(p_search) || '%'
        OR u.name ILIKE '%' || trim(p_search) || '%')
      AND (
        (p_filter = 'month' AND i.status = 'pending'
          AND i.due_date >= v_month AND i.due_date < v_month + interval '1 month')
        OR (p_filter = 'overdue' AND i.status IN ('pending','overdue')
          AND i.due_date >= v_month - interval '2 months' AND i.due_date < v_month)
        OR (p_filter = 'paid' AND i.status = 'paid' AND EXISTS (
          SELECT 1 FROM public.payments pay WHERE pay.installment_id = i.id
            AND coalesce(pay.closing_month, pay.payment_month) = v_month AND pay.is_cancelled = false))
      )
  ), groups AS MATERIALIZED (
    SELECT group_key, min(due_date) AS due_date FROM matched GROUP BY group_key
  ), page_groups AS (
    SELECT group_key FROM groups ORDER BY due_date, group_key
    LIMIT 10 OFFSET ((p_page::bigint - 1) * 10)
  ), page_rows AS MATERIALIZED (
    SELECT m.* FROM matched m JOIN page_groups g USING (group_key)
  ), paid_counts AS (
    SELECT i.policy_id, count(*) AS paid_count FROM public.installments i
    WHERE i.status = 'paid' AND i.policy_id IN (SELECT policy_id FROM page_rows)
    GROUP BY i.policy_id
  )
  SELECT jsonb_build_object(
    'totalCount', (SELECT count(*) FROM groups),
    'totalPages', greatest(1, (SELECT ceil(count(*) / 10.0)::integer FROM groups)),
    'installments', coalesce((
      SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object(
        'policy', to_jsonb(p) || jsonb_build_object(
          'customer', CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('name', c.name, 'phone', c.phone, 'national_id', c.national_id) END,
          'owner', CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('name', u.name) END),
        'paid_installments_count', coalesce(pc.paid_count, 0))
        ORDER BY r.due_date, r.group_key, i.id)
      FROM page_rows r
      JOIN public.installments i ON i.id = r.id
      JOIN public.policies p ON p.id = i.policy_id
      LEFT JOIN public.customers c ON c.id = p.customer_id
      LEFT JOIN public.users u ON u.id = p.owner_id
      LEFT JOIN paid_counts pc ON pc.policy_id = i.policy_id
    ), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
