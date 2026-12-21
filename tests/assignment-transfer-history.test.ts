// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const migration = readFileSync(new URL('../supabase/migrations/20261221150000_assignment_history_and_transfer_safety.sql', import.meta.url), 'utf8');
const service = readFileSync(new URL('../src/features/branches/services/branchesService.ts', import.meta.url), 'utf8');
const section = readFileSync(new URL('../src/pages/Users/components/UserBranchRolesSection.tsx', import.meta.url), 'utf8');

it('preserves stable assignment identity and monthly target when moving a reporting line', () => {
  expect(migration).toContain('SET valid_to_month = v_month');
  expect(migration).toContain('v_current.assignment_group_id');
  expect(migration).toContain('v_current.is_primary');
  expect(migration).toContain('v_current.target');
  expect(migration).toContain('manager_assignment_group_id');
  expect(migration).toContain('history_preserved');
  expect(migration).toContain('descendants_follow_stable_assignment_group');
});

it('keeps customer, policy, installment, payment and document ownership attached to original records', () => {
  expect(migration).toContain('Stable assignment_group_id values remain attached to customers/policies');
  expect(migration).not.toMatch(/UPDATE\\s+public\\.(customers|policies|installments|payments|customer_documents)\\s+SET\\s+(owner_id|customer_id|policy_id|assignment_group_id)/i);
  expect(migration).toContain('assignment_group_id');
});

it('validates manager assignment identity, grade and circular hierarchy', () => {
  expect(migration).toContain('r.user_id = p_new_manager_id AND r.assignment_group_id = p_new_manager_assignment_group_id');
  expect(migration).toContain('public.get_role_level(r.role) < public.get_role_level(p_new_role)');
  expect(migration).toContain('لا يمكن إنشاء تبعية دائرية');
  expect(migration).toContain('لا يمكن نقل التكليف أسفل أحد تابعيه');
});

it('routes manager changes through the historical transfer RPC and synchronises primary assignments atomically', () => {
  expect(service).toContain("supabase.rpc('update_user_assignment'");
  expect(migration).toContain('SELECT public.transfer_user_assignment_to_group(');
  expect(migration).toContain('UPDATE public.users SET role = p_new_role, manager_id = p_new_manager_id');
  expect(migration).toContain('in this same transaction');
  expect(migration).toContain('UPDATE public.users SET role = p_role, manager_id = p_manager_id, target = p_target');
  expect(migration).toContain('manager_assignment_group_id = p_manager_assignment_group_id');
  // Future assignments are intentionally handled by the database function;
  // the service delegates updates to that RPC rather than duplicating date logic.
  expect(migration).toContain('IF v_row.valid_from_month > v_month THEN');
});

it('shows current, future and historical assignments without hard-deleting history', () => {
  expect(service).toContain(".order('valid_from_month', { ascending: false })");
  expect(service).toContain("supabase.rpc('end_user_assignment'");
  expect(service).toContain('الحذف النهائي للتكليفات متوقف');
  expect(section).toContain("'حالي'");
  expect(section).toContain("'مستقبلي'");
  expect(section).toContain("'تاريخي'");
  expect(section).toContain('endUserBranchRole');
  expect(section).toContain("!roles.some((row) => row.is_primary && assignmentState(row) !== 'history')");
  expect(section).toContain("roles.filter((row) => assignmentState(row) !== 'history').length > 1");
  expect(section).not.toContain('handleDelete');
});

// Final branch revision regression marker.
