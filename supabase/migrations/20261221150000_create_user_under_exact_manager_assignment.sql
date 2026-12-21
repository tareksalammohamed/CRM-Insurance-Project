-- Resolve a new user's manager by the exact organisational assignment,
-- not merely by branch_id. This supports managers with multiple assignments
-- in the same branch without changing existing assignment history or targets.
BEGIN;

CREATE OR REPLACE FUNCTION public.sync_primary_branch_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch_id uuid;
  v_meta_branch_id uuid;
  v_meta_manager_assignment_group_id uuid;
  v_manager_assignment_group_id uuid;
  v_manager_assignment public.user_branch_roles;
  v_manager_assignment_count integer;
  v_month date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1
      FROM public.user_branch_roles
      WHERE user_id = NEW.id
        AND is_primary = true
        AND valid_from_month <= v_month
        AND (valid_to_month IS NULL OR valid_to_month > v_month)
    ) THEN
      RETURN NEW;
    END IF;

    SELECT
      (raw_user_meta_data->>'branch_id')::uuid,
      (raw_user_meta_data->>'manager_assignment_group_id')::uuid
    INTO v_meta_branch_id, v_meta_manager_assignment_group_id
    FROM auth.users
    WHERE id = NEW.id;

    IF NEW.manager_id IS NULL THEN
      IF v_meta_branch_id IS NOT NULL THEN
        v_branch_id := v_meta_branch_id;
      ELSE
        SELECT id INTO v_branch_id
        FROM public.branches
        WHERE is_headquarters = true
        ORDER BY created_at
        LIMIT 1;
      END IF;
    ELSE
      IF v_meta_manager_assignment_group_id IS NOT NULL THEN
        SELECT *
        INTO v_manager_assignment
        FROM public.user_branch_roles r
        WHERE r.assignment_group_id = v_meta_manager_assignment_group_id
          AND r.user_id = NEW.manager_id
          AND r.valid_from_month <= v_month
          AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
        ORDER BY r.valid_from_month DESC
        LIMIT 1;
      ELSE
        SELECT count(*)
        INTO v_manager_assignment_count
        FROM public.user_branch_roles r
        WHERE r.user_id = NEW.manager_id
          AND r.valid_from_month <= v_month
          AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
          AND public.get_role_level(r.role) < public.get_role_level(NEW.role);

        IF v_manager_assignment_count = 1 THEN
          SELECT *
          INTO v_manager_assignment
          FROM public.user_branch_roles r
          WHERE r.user_id = NEW.manager_id
            AND r.valid_from_month <= v_month
            AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
            AND public.get_role_level(r.role) < public.get_role_level(NEW.role)
          ORDER BY r.is_primary DESC, r.valid_from_month DESC
          LIMIT 1;
        ELSE
          RAISE EXCEPTION
            'يجب تحديد manager_assignment_group_id للمستخدم الجديد: المدير المباشر له % تكليفات حالية مناسبة.',
            COALESCE(v_manager_assignment_count, 0);
        END IF;
      END IF;

      IF v_manager_assignment.assignment_group_id IS NULL THEN
        RAISE EXCEPTION 'التكليف الإداري المختار غير موجود أو غير فعال للمدير المباشر.';
      END IF;

      IF public.get_role_level(v_manager_assignment.role) >= public.get_role_level(NEW.role) THEN
        RAISE EXCEPTION 'درجة التكليف الإداري المختار ليست أعلى من درجة المستخدم الجديد.';
      END IF;

      IF v_meta_branch_id IS NOT NULL
         AND v_meta_branch_id IS DISTINCT FROM v_manager_assignment.branch_id THEN
        RAISE EXCEPTION 'الفرع المحدد لا يتطابق مع التكليف الإداري المختار.';
      END IF;

      v_branch_id := v_manager_assignment.branch_id;
      v_manager_assignment_group_id := v_manager_assignment.assignment_group_id;
    END IF;

    IF v_branch_id IS NULL THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.user_branch_roles (
      user_id, branch_id, role, manager_id, manager_assignment_group_id,
      is_primary, assignment_name, valid_from_month, target
    ) VALUES (
      NEW.id, v_branch_id, NEW.role, NEW.manager_id,
      CASE WHEN NEW.manager_id IS NULL THEN NULL ELSE v_manager_assignment_group_id END,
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

COMMENT ON FUNCTION public.sync_primary_branch_role() IS
  'Creates the primary assignment using the explicitly selected manager assignment_group_id; preserves existing assignment history and target synchronization.';

COMMIT;
NOTIFY pgrst, 'reload schema';
