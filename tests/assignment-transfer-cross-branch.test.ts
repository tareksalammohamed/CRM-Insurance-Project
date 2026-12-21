// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const migration = readFileSync(new URL('../supabase/migrations/20261221173000_cross_branch_assignment_transfer.sql', import.meta.url), 'utf8');
const service = readFileSync(new URL('../src/features/branches/services/branchesService.ts', import.meta.url), 'utf8');
const section = readFileSync(new URL('../src/pages/Users/components/UserBranchRolesSection.tsx', import.meta.url), 'utf8');
const hierarchy = readFileSync(new URL('../src/lib/branchHierarchy.ts', import.meta.url), 'utf8');
const closing = readFileSync(new URL('../src/pages/MonthlyClosing/index.tsx', import.meta.url), 'utf8');
const collection = readFileSync(new URL('../src/pages/Collection/services/collectionService.ts', import.meta.url), 'utf8');
const commissions = readFileSync(new URL('../src/pages/Commissions/services/commissionsService.ts', import.meta.url), 'utf8');
const year2 = readFileSync(new URL('../src/pages/Collection/year2/year2CollectionService.ts', import.meta.url), 'utf8');
const databaseTypes = readFileSync(new URL('../src/lib/database.types.ts', import.meta.url), 'utf8');

it('moves the selected assignment subtree to another active branch while preserving stable assignment identities', () => {
  expect(migration).toContain('transfer_assignment_subtree_to_branch');
  expect(migration).toContain('p_new_branch_id');
  expect(migration).toContain('WITH RECURSIVE subtree AS');
  expect(migration).toContain('manager_assignment_group_id');
  expect(migration).toContain('SET valid_to_month = v_month');
  expect(migration).toContain('v_row.valid_to_month, v_row.target');
  expect(migration).toContain('SET branch_id = p_new_branch_id');
  expect(migration).toContain('UPDATE public.policies');
  expect(migration).toContain('financial_records_rewritten');
  expect(migration).toContain('history_preserved');
  expect(migration).toContain('moved_assignment_group_ids');
  expect(migration).toContain('توجد تكليفات مستقبلية داخل المجموعة أو تابعة لها');
  expect(migration).toContain('REVOKE ALL ON FUNCTION public.transfer_assignment_subtree_to_branch');
  expect(migration).toContain('لا يمكن لمدير التطوير نقل التكليفات إلى الفرع الرئيسي');
});

it('allows selecting the destination branch and exact active manager assignment in the user form', () => {
  expect(section).toContain('transferBranchId');
  expect(section).toContain('الفرع الجديد');
  expect(section).toContain('المراقب / التكليف الإداري الجديد');
  expect(section).toContain("m.branch_id === transferBranchId");
  expect(section).toContain('transferAssignmentSubtreeToBranch');
  expect(service).toContain("supabase.rpc('transfer_assignment_subtree_to_branch'");
  expect(service).toContain('clearAllDataCache');
  expect(databaseTypes).toContain('transfer_assignment_subtree_to_branch');
  expect(databaseTypes).toContain('get_user_subtree_branch_aware_at_month');
});

it('resolves branch hierarchy from the assignment version active in the selected month', () => {
  expect(migration).toContain('get_user_subtree_branch_aware_at_month');
  expect(migration).toContain('get_org_node_production_branch_aware');
  expect(migration).toContain('p_month_start');
  expect(hierarchy).toContain("supabase.rpc('get_user_subtree_branch_aware_at_month'");
  expect(closing).toContain('fetchUserSubtreeIds(user!.id, currentBranchId, monthStr)');
  expect(closing).toContain('fetchBranchRoleMap(currentBranchId, ids, monthStr)');
});

it('keeps collection and renewal reports attributed to the branch active in each accounting month', () => {
  expect(migration).toContain('branch_assignment.assignment_group_id = p.assignment_group_id');
  expect(migration).toContain('branch_assignment.valid_to_month > v_month');
  expect(collection).toContain('fetchBranchAssignmentGroupIdsAtMonth');
  expect(collection).toContain('assignment_group_id,status');
  expect(commissions).toContain('assignmentBelongsToBranchAtMonth');
  expect(year2).toContain('assignmentBelongsToBranchAtMonth');
});

it('does not rewrite installment or payment rows during a branch transfer', () => {
  expect(migration).not.toMatch(/UPDATE\s+public\.(installments|payments|closing_payments|year2_payments)\s+SET/i);
  expect(migration).not.toMatch(/DELETE\s+FROM\s+public\.(installments|payments|closing_payments|year2_payments)/i);
});
