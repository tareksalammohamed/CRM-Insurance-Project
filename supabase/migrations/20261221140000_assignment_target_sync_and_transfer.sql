-- Keep the primary assignment target aligned with the legacy users.target
-- field, and preserve both the target and primary marker when an assignment is transferred.
BEGIN;

-- Older transfer versions marked the successor row non-primary and dropped
-- its target. Restore the primary marker and target for currently active
-- versions before installing the corrected transfer routine.
UPDATE public.user_branch_roles AS active
SET is_primary = true
WHERE active.valid_to_month IS NULL
  AND active.is_primary = false
  AND EXISTS (
    SELECT 1
    FROM public.user_branch_roles AS history
    WHERE history.assignment_group_id = active.assignment_group_id
      AND history.is_primary = true
  );

UPDATE public.user_branch_roles AS assignment
SET target = COALESCE(u.target, 0)
FROM public.users AS u
WHERE u.id = assignment.user_id
  AND assignment.is_primary = true
  AND assignment.valid_to_month IS NULL;

CREATE OR REPLACE FUNCTION public.sync_primary_branch_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch_id uuid;
  v_manager_branch_count integer;
  v_meta_branch_id uuid;
  v_manager_assignment_group_id uuid;
  v_month date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM public.user_branch_roles
      WHERE user_id = NEW.id
        AND is_primary = true
        AND valid_from_month <= v_month
        AND (valid_to_month IS NULL OR valid_to_month > v_month)
    ) THEN
      RETURN NEW;
    END IF;

    SELECT (raw_user_meta_data->>'branch_id')::uuid
    INTO v_meta_branch_id
    FROM auth.users
    WHERE id = NEW.id;

    IF v_meta_branch_id IS NOT NULL THEN
      v_branch_id := v_meta_branch_id;
    ELSIF NEW.manager_id IS NULL THEN
      SELECT id INTO v_branch_id
      FROM public.branches
      WHERE is_headquarters = true
      ORDER BY created_at
      LIMIT 1;
    ELSE
      SELECT count(DISTINCT branch_id)
      INTO v_manager_branch_count
      FROM public.user_branch_roles
      WHERE user_id = NEW.manager_id
        AND valid_from_month <= v_month
        AND (valid_to_month IS NULL OR valid_to_month > v_month);

      IF v_manager_branch_count = 1 THEN
        SELECT branch_id INTO v_branch_id
        FROM public.user_branch_roles
        WHERE user_id = NEW.manager_id
          AND valid_from_month <= v_month
          AND (valid_to_month IS NULL OR valid_to_month > v_month)
        ORDER BY is_primary DESC, valid_from_month DESC
        LIMIT 1;
      ELSE
        RAISE EXCEPTION
          'تعذر تحديد الفرع الافتراضي للمستخدم الجديد (%): المدير المباشر له % فرع/فروع. يجب تمرير branch_id صراحة عند الإنشاء.',
          NEW.id, COALESCE(v_manager_branch_count, 0);
      END IF;
    END IF;

    IF v_branch_id IS NULL THEN
      RETURN NEW;
    END IF;

    IF NEW.manager_id IS NOT NULL THEN
      SELECT r.assignment_group_id
      INTO v_manager_assignment_group_id
      FROM public.user_branch_roles r
      WHERE r.user_id = NEW.manager_id
        AND r.branch_id = v_branch_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      ORDER BY r.is_primary DESC, r.valid_from_month DESC
      LIMIT 1;
    END IF;

    INSERT INTO public.user_branch_roles (
      user_id, branch_id, role, manager_id, manager_assignment_group_id,
      is_primary, assignment_name, valid_from_month, target
    ) VALUES (
      NEW.id, v_branch_id, NEW.role, NEW.manager_id, v_manager_assignment_group_id,
      true, NEW.role::text, v_month, COALESCE(NEW.target, 0)
    );

    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.manager_id IS DISTINCT FROM OLD.manager_id
       OR NEW.target IS DISTINCT FROM OLD.target THEN
      UPDATE public.user_branch_roles AS assignment
      SET role = NEW.role,
          manager_id = NEW.manager_id,
          manager_assignment_group_id = CASE
            WHEN NEW.manager_id IS NULL THEN NULL
            ELSE (
              SELECT manager_assignment.assignment_group_id
              FROM public.user_branch_roles AS manager_assignment
              WHERE manager_assignment.user_id = NEW.manager_id
                AND manager_assignment.branch_id = assignment.branch_id
                AND manager_assignment.valid_from_month <= v_month
                AND (manager_assignment.valid_to_month IS NULL OR manager_assignment.valid_to_month > v_month)
              ORDER BY manager_assignment.is_primary DESC, manager_assignment.valid_from_month DESC
              LIMIT 1
            )
          END,
          target = COALESCE(NEW.target, 0),
          updated_at = now()
      WHERE assignment.user_id = NEW.id
        AND assignment.is_primary = true
        AND assignment.valid_from_month <= v_month
        AND (assignment.valid_to_month IS NULL OR assignment.valid_to_month > v_month);
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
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
  ORDER BY r.is_primary DESC, r.valid_from_month DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'المدير الجديد غير صالح أو ليس في نفس الفرع أو درجته الوظيفية غير مناسبة';
  END IF;

  UPDATE public.user_branch_roles
  SET valid_to_month = v_month, updated_at = now()
  WHERE id = v_current.id;

  INSERT INTO public.user_branch_roles (
    user_id, branch_id, role, manager_id, manager_assignment_group_id,
    is_primary, assignment_group_id, assignment_name, valid_from_month, target
  ) VALUES (
    v_current.user_id, v_current.branch_id, v_current.role, p_new_manager_id,
    v_manager.assignment_group_id, v_current.is_primary, v_current.assignment_group_id,
    v_current.assignment_name, v_month, v_current.target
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



REVOKE ALL ON FUNCTION public.sync_primary_branch_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_primary_branch_role() TO authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
