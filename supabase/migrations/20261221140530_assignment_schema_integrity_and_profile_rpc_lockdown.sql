BEGIN;

ALTER TABLE public.user_branch_roles
  ALTER COLUMN assignment_group_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN assignment_group_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_branch_roles'::regclass
      AND conname = 'user_branch_roles_manager_assignment_pair_check'
  ) THEN
    ALTER TABLE public.user_branch_roles
      ADD CONSTRAINT user_branch_roles_manager_assignment_pair_check
      CHECK (
        (manager_id IS NULL AND manager_assignment_group_id IS NULL)
        OR (manager_id IS NOT NULL AND manager_assignment_group_id IS NOT NULL)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_branch_roles'::regclass
      AND conname = 'user_branch_roles_valid_month_range_check'
  ) THEN
    ALTER TABLE public.user_branch_roles
      ADD CONSTRAINT user_branch_roles_valid_month_range_check
      CHECK (valid_to_month IS NULL OR valid_to_month > valid_from_month) NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.user_branch_roles
  VALIDATE CONSTRAINT user_branch_roles_manager_assignment_pair_check;
ALTER TABLE public.user_branch_roles
  VALIDATE CONSTRAINT user_branch_roles_valid_month_range_check;

CREATE INDEX IF NOT EXISTS idx_closing_period_extensions_created_by
  ON public.closing_period_extensions(created_by);
CREATE INDEX IF NOT EXISTS idx_closing_period_extensions_updated_by
  ON public.closing_period_extensions(updated_by);

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated, service_role;

COMMENT ON COLUMN public.user_branch_roles.assignment_group_id IS
  'Required stable identity of an organisational assignment; dated rows preserve its history.';

COMMIT;
NOTIFY pgrst, 'reload schema';
