BEGIN;

-- Limit month-aware hierarchy reads to the caller's own subtree.
-- The helper is SECURITY DEFINER for consistent access to assignment history,
-- so authorization must be enforced inside the function itself.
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
  v_month date := date_trunc('month', p_as_of_month)::date;
  v_caller_scope uuid[];
  v_result uuid[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول';
  END IF;

  IF p_user_id IS NULL OR p_as_of_month IS NULL THEN
    RAISE EXCEPTION 'المستخدم وشهر التقرير مطلوبان';
  END IF;

  IF p_branch_id IS NULL THEN
    IF p_user_id <> auth.uid() THEN
      v_caller_scope := COALESCE(public.get_user_subtree(auth.uid()), ARRAY[auth.uid()]::uuid[]);
      IF NOT p_user_id = ANY(v_caller_scope) THEN
        RAISE EXCEPTION 'لا يمكنك الاطلاع على بيانات خارج نطاق إدارتك';
      END IF;
    END IF;

    RETURN COALESCE(public.get_user_subtree(p_user_id), ARRAY[p_user_id]::uuid[]);
  END IF;

  IF p_user_id <> auth.uid() THEN
    -- The recursive call terminates immediately because its user is auth.uid().
    v_caller_scope := public.get_user_subtree_branch_aware_at_month(
      auth.uid(), p_branch_id, v_month
    );
    IF NOT p_user_id = ANY(v_caller_scope) THEN
      RAISE EXCEPTION 'لا يمكنك الاطلاع على بيانات خارج نطاق إدارتك';
    END IF;
  END IF;

  WITH RECURSIVE active_assignments AS (
    SELECT r.assignment_group_id, r.user_id
    FROM public.user_branch_roles r
    WHERE r.branch_id = p_branch_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ),
  subtree AS (
    SELECT a.assignment_group_id, a.user_id
    FROM active_assignments a
    WHERE a.user_id = p_user_id

    UNION ALL

    SELECT child.assignment_group_id, child.user_id
    FROM active_assignments child
    JOIN subtree parent
      ON child.assignment_group_id IN (
        SELECT r.assignment_group_id
        FROM public.user_branch_roles r
        WHERE r.manager_assignment_group_id = parent.assignment_group_id
          AND r.branch_id = p_branch_id
          AND r.valid_from_month <= v_month
          AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      )
  )
  SELECT COALESCE(array_agg(DISTINCT user_id), ARRAY[p_user_id]::uuid[])
  INTO v_result
  FROM subtree;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_user_subtree_branch_aware_at_month(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_subtree_branch_aware_at_month(uuid, uuid, date) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
