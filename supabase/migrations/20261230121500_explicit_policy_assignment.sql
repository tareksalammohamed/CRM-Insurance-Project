-- Explicit assignment for policy issuance. Existing policies are not rewritten.
CREATE OR REPLACE FUNCTION public.policy_assignment_options(p_owner_id uuid)
RETURNS TABLE(assignment_group_id uuid, assignment_name text, branch_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.assignment_group_id, coalesce(nullif(r.assignment_name,''), 'الإدارة ' || r.assignment_group_id::text), r.branch_id
  FROM public.user_branch_roles r
  WHERE auth.uid() IS NOT NULL AND p_owner_id = ANY(public.get_user_subtree(auth.uid()))
    AND r.user_id = p_owner_id
    AND r.valid_from_month <= date_trunc('month', current_date)::date
    AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', current_date)::date)
  ORDER BY r.is_primary DESC, r.valid_from_month, r.assignment_group_id;
$$;
REVOKE ALL ON FUNCTION public.policy_assignment_options(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.policy_assignment_options(uuid) TO authenticated;

-- Both wrappers run in one transaction with the existing issuance operation.
CREATE OR REPLACE FUNCTION public.create_assigned_policy_op(
 p_operation_id uuid, p_policy_number text, p_customer_id uuid, p_policy_type policy_type,
 p_start_date date, p_payment_method payment_method, p_premium_amount numeric,
 p_sum_assured numeric, p_notes text, p_owner_id uuid, p_assignment_group_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_result jsonb; v_branch uuid; v_policy uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.policy_assignment_options(p_owner_id) a WHERE a.assignment_group_id = p_assignment_group_id) THEN
  RAISE EXCEPTION 'اختر إدارة صحيحة تابعة لصاحب الوثيقة';
 END IF;
 SELECT a.branch_id INTO v_branch FROM public.policy_assignment_options(p_owner_id) a WHERE a.assignment_group_id = p_assignment_group_id;
 v_result := public.create_policy_op(p_operation_id,p_policy_number,p_customer_id,p_policy_type,p_start_date,p_payment_method,p_premium_amount,p_sum_assured,p_notes,p_owner_id);
 IF v_result ? 'error' THEN RETURN v_result; END IF;
 v_policy := (v_result->>'policy_id')::uuid;
 IF NOT EXISTS (SELECT 1 FROM public.policies WHERE id=v_policy AND branch_id=v_branch AND owner_id=p_owner_id) THEN
  RAISE EXCEPTION 'الإدارة المختارة لا تتبع فرع الوثيقة';
 END IF;
 -- A retry must not move an already issued policy to a different assignment.
 UPDATE public.policies SET assignment_group_id=p_assignment_group_id WHERE id=v_policy;
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.create_assigned_policy_op(uuid,text,uuid,policy_type,date,payment_method,numeric,numeric,text,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_assigned_policy_op(uuid,text,uuid,policy_type,date,payment_method,numeric,numeric,text,uuid,uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
