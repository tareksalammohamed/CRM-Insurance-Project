// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const service = readFileSync(new URL('../src/pages/Collection/services/collectionService.ts', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../src/pages/Collection/hooks/useCollectionMaintenance.ts', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261221141818_schedule_overdue_policy_cancellation_and_lock_internal_rpcs.sql', import.meta.url), 'utf8');

it('keeps opening the collection page read-only for global overdue-policy cancellation', () => {
  expect(service).not.toContain("supabase.rpc('cancel_severely_overdue_policies')");
  expect(hook).toContain('pg_cron');
  expect(hook).not.toContain('cancelSeverelyOverduePolicies');
});

it('runs overdue-policy cancellation on the database schedule and keeps it out of the client RPC surface', () => {
  expect(migration).toContain("cron.schedule(");
  expect(migration).toContain("'0 0 * * *'");
  expect(migration).toContain('REVOKE ALL ON FUNCTION public.cancel_severely_overdue_policies() FROM PUBLIC, anon, authenticated');
  expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.cancel_severely_overdue_policies() TO service_role');
});
