-- Harden assignment lifecycle and preserve complete organisational ownership on transfers.
-- Stable assignment_group_id values remain attached to customers/policies. Installments,
-- payments and customer documents remain attached through their existing customer/policy
-- foreign keys. The whole subtree therefore follows the new manager prospectively while
-- the closed assignment version remains available to historical reporting.
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_assignment_manager_chain()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_month date := date_trunc('month', NEW.valid_from_month)::date;
  v_manager public.user_branch_roles;
  v_cycle boolean := false;
BEGIN
  IF NEW.manager_id IS NULL THEN
    IF NEW.manager_assignment_group_id IS NOT NULL THEN
      RAISE EXCEPTION 'لا يمكن تحديد مجموعة مدير بدون مدير مباشر';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.manager_assignment_group_id IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد التكليف الإداري للمدير المباشر';
  END IF;

  SELECT r.* INTO v_manager
  FROM public.user_branch_roles r
  WHERE r.assignment_group_id = NEW.manager_assignment_group_id
    AND r.user_id = NEW.manager_id AND r.branch_id = NEW.branch_id
    AND r.valid_from_month <= v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ORDER BY r.valid_from_month DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'المدير المحدد ليس له تكليف نشط مطابق في نفس الفرع خلال تاريخ السريان';
  END IF;
  IF public.get_role_level(v_manager.role) >= public.get_role_level(NEW.role) THEN
    RAISE EXCEPTION 'لا يمكن إسناد التكليف إلى مدير درجته الوظيفية مساوية أو أدنى';
  END IF;

  IF NEW.assignment_group_id IS NOT NULL THEN
    WITH RECURSIVE ancestors AS (
      SELECT r.assignment_group_id, r.manager_assignment_group_id
      FROM public.user_branch_roles r
      WHERE r.assignment_group_id = NEW.manager_assignment_group_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      UNION
      SELECT p.assignment_group_id, p.manager_assignment_group_id
      FROM public.user_branch_roles p
      JOIN ancestors a ON p.assignment_group_id = a.manager_assignment_group_id
      WHERE p.valid_from_month <= v_month
        AND (p.valid_to_month IS NULL OR p.valid_to_month > v_month)
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE assignment_group_id = NEW.assignment_group_id)
    INTO v_cycle;
    IF v_cycle THEN
      RAISE EXCEPTION 'لا يمكن إنشاء تبعية دائرية داخل الهيكل الإداري';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_assignment_manager_chain ON public.user_branch_roles;
CREATE TRIGGER trg_validate_assignment_manager_chain
BEFORE INSERT OR UPDATE OF user_id, branch_id, role, manager_id,
  manager_assignment_group_id, assignment_group_id, valid_from_month, valid_to_month
ON public.user_branch_roles FOR EACH ROW
EXECUTE FUNCTION public.validate_assignment_manager_chain();

CREATE OR REPLACE FUNCTION public.transfer_user_assignment(
  p_assignment_group_id uuid, p_new_manager_id uuid, p_effective_month date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_month date := date_trunc('month', p_effective_month)::date;
  v_current_month date := date_trunc('month', CURRENT_DATE)::date;
  v_current public.user_branch_roles;
  v_manager public.user_branch_roles;
  v_new_id uuid;
  v_new_manager_assignment_group_id uuid := NULL;
  v_cycle boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول قبل نقل التبعية'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid()
    AND role IN ('super_admin', 'development_manager')) THEN
    RAISE EXCEPTION 'ليس لديك صلاحية نقل التبعية';
  END IF;
  IF v_month <> v_current_month THEN
    RAISE EXCEPTION 'يتم تنفيذ نقل التبعية من الشهر التشغيلي الحالي فقط لضمان تطابق بيانات المستخدم مع الهيكل الساري';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_assignment_group_id::text));
  SELECT * INTO v_current FROM public.user_branch_roles r
  WHERE r.assignment_group_id = p_assignment_group_id
    AND r.valid_from_month <= v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ORDER BY r.valid_from_month DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'التكليف غير موجود أو غير فعال في تاريخ النقل المحدد'; END IF;

  IF p_new_manager_id IS NOT NULL THEN
    SELECT * INTO v_manager FROM public.user_branch_roles r
    WHERE r.user_id = p_new_manager_id AND r.branch_id = v_current.branch_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      AND public.get_role_level(r.role) < public.get_role_level(v_current.role)
    ORDER BY r.is_primary DESC, r.valid_from_month DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'المدير الجديد غير صالح أو غير نشط في نفس الفرع أو درجته الوظيفية غير مناسبة';
    END IF;
    v_new_manager_assignment_group_id := v_manager.assignment_group_id;
    IF v_manager.assignment_group_id = v_current.assignment_group_id THEN
      RAISE EXCEPTION 'لا يمكن إسناد التكليف إلى نفسه';
    END IF;
    WITH RECURSIVE ancestors AS (
      SELECT r.assignment_group_id, r.manager_assignment_group_id
      FROM public.user_branch_roles r
      WHERE r.assignment_group_id = v_manager.assignment_group_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      UNION
      SELECT p.assignment_group_id, p.manager_assignment_group_id
      FROM public.user_branch_roles p
      JOIN ancestors a ON p.assignment_group_id = a.manager_assignment_group_id
      WHERE p.valid_from_month <= v_month
        AND (p.valid_to_month IS NULL OR p.valid_to_month > v_month)
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE assignment_group_id = p_assignment_group_id)
    INTO v_cycle;
    IF v_cycle THEN RAISE EXCEPTION 'لا يمكن نقل التكليف أسفل أحد تابعيه؛ سيؤدي ذلك إلى دورة إدارية'; END IF;
  END IF;

  IF v_current.valid_from_month = v_month THEN
    UPDATE public.user_branch_roles SET manager_id = p_new_manager_id,
      manager_assignment_group_id = v_new_manager_assignment_group_id, updated_at = now()
    WHERE id = v_current.id RETURNING id INTO v_new_id;
  ELSE
    UPDATE public.user_branch_roles SET valid_to_month = v_month, updated_at = now()
    WHERE id = v_current.id;
    INSERT INTO public.user_branch_roles (
      user_id, branch_id, role, manager_id, manager_assignment_group_id,
      is_primary, assignment_group_id, assignment_name, valid_from_month, target
    ) VALUES (
      v_current.user_id, v_current.branch_id, v_current.role, p_new_manager_id,
      v_new_manager_assignment_group_id, v_current.is_primary, v_current.assignment_group_id,
      v_current.assignment_name, v_month, v_current.target
    ) RETURNING id INTO v_new_id;
  END IF;

  -- For primary assignments, keep the legacy user profile aligned. The existing
  -- users trigger synchronises role/manager/target back to the active primary row.
  IF v_current.is_primary THEN
    UPDATE public.users SET manager_id = p_new_manager_id WHERE id = v_current.user_id;
  END IF;

  PERFORM public.log_activity('user_transfer'::public.action_type, 'user_assignment',
    v_new_id,
    jsonb_build_object(
      'assignment_group_id', p_assignment_group_id,
      'old_manager_id', v_current.manager_id,
      'old_manager_assignment_group_id', v_current.manager_assignment_group_id,
      'new_manager_id', p_new_manager_id,
      'new_manager_assignment_group_id', v_new_manager_assignment_group_id,
      'effective_month', v_month, 'history_preserved', true,
      'descendants_follow_stable_assignment_group', true
    ), jsonb_build_object('assignment_group_id', p_assignment_group_id));
  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_user_assignment_to_group(
  p_assignment_group_id uuid, p_new_manager_id uuid, p_new_manager_assignment_group_id uuid, p_new_role public.user_role, p_effective_month date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_month date := date_trunc('month', p_effective_month)::date;
  v_current_month date := date_trunc('month', CURRENT_DATE)::date;
  v_current public.user_branch_roles;
  v_manager public.user_branch_roles;
  v_new_id uuid;
  v_new_manager_assignment_group_id uuid := NULL;
  v_cycle boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول قبل نقل التبعية'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid()
    AND role IN ('super_admin', 'development_manager')) THEN
    RAISE EXCEPTION 'ليس لديك صلاحية نقل التبعية';
  END IF;
  IF v_month <> v_current_month THEN
    RAISE EXCEPTION 'يتم تنفيذ نقل التبعية من الشهر التشغيلي الحالي فقط لضمان تطابق بيانات المستخدم مع الهيكل الساري';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_assignment_group_id::text));
  SELECT * INTO v_current FROM public.user_branch_roles r
  WHERE r.assignment_group_id = p_assignment_group_id
    AND r.valid_from_month <= v_month
    AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
  ORDER BY r.valid_from_month DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'التكليف غير موجود أو غير فعال في تاريخ النقل المحدد'; END IF;

  IF p_new_manager_id IS NOT NULL THEN
    SELECT * INTO v_manager FROM public.user_branch_roles r
    WHERE r.user_id = p_new_manager_id AND r.assignment_group_id = p_new_manager_assignment_group_id AND r.branch_id = v_current.branch_id
      AND r.valid_from_month <= v_month
      AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      AND public.get_role_level(r.role) < public.get_role_level(p_new_role)
    ORDER BY r.is_primary DESC, r.valid_from_month DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'المدير الجديد غير صالح أو غير نشط في نفس الفرع أو درجته الوظيفية غير مناسبة';
    END IF;
    v_new_manager_assignment_group_id := v_manager.assignment_group_id;
    IF v_manager.assignment_group_id = v_current.assignment_group_id THEN
      RAISE EXCEPTION 'لا يمكن إسناد التكليف إلى نفسه';
    END IF;
    WITH RECURSIVE ancestors AS (
      SELECT r.assignment_group_id, r.manager_assignment_group_id
      FROM public.user_branch_roles r
      WHERE r.assignment_group_id = v_manager.assignment_group_id
        AND r.valid_from_month <= v_month
        AND (r.valid_to_month IS NULL OR r.valid_to_month > v_month)
      UNION
      SELECT p.assignment_group_id, p.manager_assignment_group_id
      FROM public.user_branch_roles p
      JOIN ancestors a ON p.assignment_group_id = a.manager_assignment_group_id
      WHERE p.valid_from_month <= v_month
        AND (p.valid_to_month IS NULL OR p.valid_to_month > v_month)
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE assignment_group_id = p_assignment_group_id)
    INTO v_cycle;
    IF v_cycle THEN RAISE EXCEPTION 'لا يمكن نقل التكليف أسفل أحد تابعيه؛ سيؤدي ذلك إلى دورة إدارية'; END IF;
  END IF;

  IF v_current.valid_from_month = v_month THEN
    UPDATE public.user_branch_roles SET role = p_new_role, manager_id = p_new_manager_id,
      manager_assignment_group_id = v_new_manager_assignment_group_id, updated_at = now()
    WHERE id = v_current.id RETURNING id INTO v_new_id;
  ELSE
    UPDATE public.user_branch_roles SET valid_to_month = v_month, updated_at = now()
    WHERE id = v_current.id;
    INSERT INTO public.user_branch_roles (
      user_id, branch_id, role, manager_id, manager_assignment_group_id,
      is_primary, assignment_group_id, assignment_name, valid_from_month, target
    ) VALUES (
      v_current.user_id, v_current.branch_id, p_new_role, p_new_manager_id,
      v_new_manager_assignment_group_id, v_current.is_primary, v_current.assignment_group_id,
      v_current.assignment_name, v_month, v_current.target
    ) RETURNING id INTO v_new_id;
  END IF;

  -- For primary assignments, keep the legacy user profile aligned. The existing
  -- users trigger synchronises role/manager/target back to the active primary row.
  IF v_current.is_primary THEN
    UPDATE public.users SET role = p_new_role, manager_id = p_new_manager_id WHERE id = v_current.user_id;
  END IF;

  PERFORM public.log_activity('user_transfer'::public.action_type, 'user_assignment',
    v_new_id,
    jsonb_build_object(
      'assignment_group_id', p_assignment_group_id,
      'old_manager_id', v_current.manager_id,
      'old_manager_assignment_group_id', v_current.manager_assignment_group_id,
      'new_manager_id', p_new_manager_id,
      'new_manager_assignment_group_id', v_new_manager_assignment_group_id,
      'effective_month', v_month, 'history_preserved', true,
      'descendants_follow_stable_assignment_group', true
    ), jsonb_build_object('assignment_group_id', p_assignment_group_id));
  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_user_assignment(
  p_assignment_id uuid, p_role public.user_role, p_manager_id uuid,
  p_manager_assignment_group_id uuid, p_assignment_name text, p_target numeric
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.user_branch_roles;
  v_target_id uuid;
  v_month date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid()
      AND role IN ('super_admin', 'development_manager')
  ) THEN RAISE EXCEPTION 'ليس لديك صلاحية تعديل التكليف'; END IF;

  SELECT * INTO v_row FROM public.user_branch_roles
  WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'التكليف غير موجود'; END IF;
  IF v_row.valid_to_month IS NOT NULL AND v_row.valid_to_month <= v_month THEN
    RAISE EXCEPTION 'لا يمكن تعديل سجل تاريخي مغلق';
  END IF;
  IF p_target IS NULL OR p_target < 0 THEN RAISE EXCEPTION 'المستهدف لا يمكن أن يكون سالبًا'; END IF;

  -- Future assignments are edited in place; the live profile is untouched.
  IF v_row.valid_from_month > v_month THEN
    UPDATE public.user_branch_roles SET role = p_role, manager_id = p_manager_id,
      manager_assignment_group_id = p_manager_assignment_group_id,
      assignment_name = NULLIF(btrim(p_assignment_name), ''), target = p_target,
      updated_at = now()
    WHERE id = p_assignment_id;
    RETURN;
  END IF;

  -- A manager change is a dated transfer, executed in this same transaction
  -- as the role/target update so validation failures roll back the whole change.
  v_target_id := p_assignment_id;
  IF v_row.manager_id IS DISTINCT FROM p_manager_id
     OR v_row.manager_assignment_group_id IS DISTINCT FROM p_manager_assignment_group_id THEN
    SELECT public.transfer_user_assignment_to_group(
      v_row.assignment_group_id, p_manager_id, p_manager_assignment_group_id, p_role, v_month
    ) INTO v_target_id;
    SELECT * INTO v_row FROM public.user_branch_roles
    WHERE id = v_target_id FOR UPDATE;
  END IF;

  IF v_row.is_primary THEN
    UPDATE public.users SET role = p_role, manager_id = p_manager_id, target = p_target
    WHERE id = v_row.user_id;
    UPDATE public.user_branch_roles SET manager_id = p_manager_id,
      manager_assignment_group_id = p_manager_assignment_group_id,
      assignment_name = NULLIF(btrim(p_assignment_name), ''),
      target = p_target, updated_at = now()
    WHERE id = v_target_id;
  ELSE
    UPDATE public.user_branch_roles SET role = p_role, manager_id = p_manager_id,
      manager_assignment_group_id = p_manager_assignment_group_id,
      assignment_name = NULLIF(btrim(p_assignment_name), ''), target = p_target,
      updated_at = now()
    WHERE id = v_target_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_user_assignment(
  p_assignment_id uuid, p_effective_month date
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.user_branch_roles;
  v_month date := date_trunc('month', p_effective_month)::date;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid()
      AND role IN ('super_admin', 'development_manager')
  ) THEN RAISE EXCEPTION 'ليس لديك صلاحية إنهاء التكليف'; END IF;
  SELECT * INTO v_row FROM public.user_branch_roles
  WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'التكليف غير موجود'; END IF;
  IF v_row.is_primary THEN
    RAISE EXCEPTION 'لا يمكن إنهاء التكليف الأساسي قبل تعيين تكليف أساسي بديل';
  END IF;
  IF v_row.valid_to_month IS NOT NULL THEN RAISE EXCEPTION 'هذا التكليف منتهٍ بالفعل'; END IF;
  IF v_month <= v_row.valid_from_month THEN
    RAISE EXCEPTION 'تاريخ الإنهاء يجب أن يكون بعد تاريخ بداية التكليف؛ لا يُحذف السجل التاريخي';
  END IF;
  UPDATE public.user_branch_roles SET valid_to_month = v_month, updated_at = now()
  WHERE id = p_assignment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_assignment_manager_chain() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transfer_user_assignment_to_group(uuid, uuid, uuid, public.user_role, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_user_assignment(uuid, public.user_role, uuid, uuid, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.end_user_assignment(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_user_assignment_to_group(uuid, uuid, uuid, public.user_role, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_user_assignment(uuid, public.user_role, uuid, uuid, text, numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.end_user_assignment(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_user_assignment(uuid, uuid, date) TO authenticated, service_role;

COMMENT ON FUNCTION public.transfer_user_assignment(uuid, uuid, date) IS
'Prospectively transfers an assignment while preserving stable ownership IDs for customers, policies, documents, installments and payments; historical manager visibility remains date-scoped.';

COMMIT;
NOTIFY pgrst, 'reload schema';
