-- Independent monthly target for each organisational assignment.
-- Existing primary assignments inherit users.target; additional assignments start at zero.
BEGIN;

ALTER TABLE public.user_branch_roles
  ADD COLUMN IF NOT EXISTS target numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE public.user_branch_roles
  DROP CONSTRAINT IF EXISTS user_branch_roles_target_nonnegative;
ALTER TABLE public.user_branch_roles
  ADD CONSTRAINT user_branch_roles_target_nonnegative CHECK (target >= 0);

UPDATE public.user_branch_roles r
SET target = COALESCE(u.target, 0)
FROM public.users u
WHERE u.id = r.user_id
  AND r.is_primary = true;

-- Return assignment identities (not user IDs) so a person holding multiple
-- positions cannot cause the same person's separate teams to be merged.
CREATE OR REPLACE FUNCTION public.get_assignment_group_subtree(
  p_assignment_group_id uuid,
  p_as_of_month date DEFAULT date_trunc('month', CURRENT_DATE)::date
) RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE viewer_scope AS (
    SELECT r.assignment_group_id, r.manager_assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.user_id = auth.uid()
      AND r.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', p_as_of_month)::date)
    UNION
    SELECT child.assignment_group_id, child.manager_assignment_group_id
    FROM public.user_branch_roles child
    JOIN viewer_scope parent
      ON child.manager_assignment_group_id = parent.assignment_group_id
    WHERE child.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (child.valid_to_month IS NULL OR child.valid_to_month > date_trunc('month', p_as_of_month)::date)
  ),
  active_nodes AS (
    SELECT r.assignment_group_id, r.manager_assignment_group_id
    FROM public.user_branch_roles r
    WHERE r.assignment_group_id = p_assignment_group_id
      AND r.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (r.valid_to_month IS NULL OR r.valid_to_month > date_trunc('month', p_as_of_month)::date)
      AND (r.user_id = auth.uid() OR r.assignment_group_id IN (SELECT assignment_group_id FROM viewer_scope))
    UNION
    SELECT child.assignment_group_id, child.manager_assignment_group_id
    FROM public.user_branch_roles child
    JOIN active_nodes parent
      ON child.manager_assignment_group_id = parent.assignment_group_id
    WHERE child.valid_from_month <= date_trunc('month', p_as_of_month)::date
      AND (child.valid_to_month IS NULL OR child.valid_to_month > date_trunc('month', p_as_of_month)::date)
  )
  SELECT COALESCE(array_agg(DISTINCT assignment_group_id), ARRAY[]::uuid[])
  FROM active_nodes;
$$;

REVOKE ALL ON FUNCTION public.get_assignment_group_subtree(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_assignment_group_subtree(uuid, date) TO authenticated, service_role;

COMMENT ON COLUMN public.user_branch_roles.target IS
  'Monthly financial target for this organisational assignment, independent from users.target and other assignments held by the same user.';

COMMIT;
NOTIFY pgrst, 'reload schema';
