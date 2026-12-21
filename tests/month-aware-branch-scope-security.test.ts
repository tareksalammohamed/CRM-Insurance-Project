import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261221174000_secure_month_aware_branch_scope.sql'),
  'utf8',
);

describe('month-aware branch scope authorization', () => {
  it('requires an authenticated caller and limits reads to their own subtree', () => {
    expect(migration).toContain('IF auth.uid() IS NULL');
    expect(migration).toContain('IF p_user_id <> auth.uid()');
    expect(migration).toContain('public.get_user_subtree_branch_aware_at_month(\n      auth.uid(), p_branch_id, v_month');
    expect(migration).toContain('لا يمكنك الاطلاع على بيانات خارج نطاق إدارتك');
  });

  it('keeps the month-specific active assignment boundary and restricted grants', () => {
    expect(migration).toContain('r.valid_from_month <= v_month');
    expect(migration).toContain('r.valid_to_month > v_month');
    expect(migration).toContain('FROM PUBLIC, anon');
    expect(migration).toContain('TO authenticated, service_role');
  });
});
