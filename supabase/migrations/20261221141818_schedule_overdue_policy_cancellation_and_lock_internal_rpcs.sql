BEGIN;

-- Global automatic cancellation is a scheduled maintenance task, not a client RPC.
REVOKE ALL ON FUNCTION public.cancel_severely_overdue_policies() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_severely_overdue_policies() TO service_role;

-- Trigger-only function: keep it out of the exposed RPC surface.
REVOKE ALL ON FUNCTION public.sync_primary_branch_role() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_primary_branch_role() TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM cron.job
    WHERE jobname = 'cancel-severely-overdue-policies'
  ) THEN
    PERFORM cron.schedule(
      'cancel-severely-overdue-policies',
      '0 0 * * *',
      'SELECT public.cancel_severely_overdue_policies();'
    );
  END IF;
END
$$;

COMMIT;
