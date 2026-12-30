import { fetchAllRows } from '../../../lib/fetchAllRows';
import { supabase } from '../../../lib/supabase';
import type { BasicUser, PaymentRow } from '../types';
import { freshDalRead as dalRead } from '../../../lib/dataAccessLayer';
import { fetchUserSubtreeIdsBranchAware, fetchBranchRoleMap as readBranchRoleMap } from '../../../lib/branchHierarchy';
import type { Branch } from '../../../features/branches/types';

// ─── data access layer: كل استعلامات Supabase الخاصة بصفحة تقفيل الشهر ───
// دوال القراءة بقت تمر من dalRead (طبقة الوصول الموحدة للبيانات) — راجع
// lib/dataAccessLayer.ts لمعرفة سلوك الأونلاين/الأوفلاين/الخطأ.

export async function fetchClosingRecord(monthStr: string) {
  const result = await dalRead(
    `monthlyClosing:record:${monthStr}`,
    async () => {
      const { data, error } = await supabase
        .from('monthly_closings')
        .select('*, closed_by:closed_by_user_id(name), opened_by:opened_by_user_id(name)')
        .eq('month', monthStr)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    { emptyValue: null as any },
  );
  return result.data;
}

// نطاق "الفرع" (المرحلة 3): لو branchId اتمرر، الشجرة بتتبنى من
// user_branch_roles الخاصة بيه بس (عبر get_user_subtree_branch_aware)؛
// من غيره بترجع لنفس سلوك get_user_subtree الأصلي العابر للفروع.
export async function fetchUserSubtreeIds(userId: string, branchId?: string | null, asOfMonth?: string): Promise<string[]> {
  return fetchUserSubtreeIdsBranchAware('monthlyClosing', userId, branchId, true, asOfMonth);
}

// خريطة role/manager_id الخاصة بنفس الفرع لكل مستخدم فى النطاق — تُستخدم
// فى بناء الهرم داخل monthlyClosingCalculator بدل users.manager_id العام.
export const fetchBranchRoleMap = (branchId: string | null | undefined, ids: string[], asOfMonth?: string) => readBranchRoleMap(branchId, ids, true, asOfMonth);

// فروع نطاق الطباعة: بدل عرض كل فروع التطبيق (fetchBranches الخاصة بشاشة
// إدارة الفروع)، بترجع بس الفروع الفعلية اللي أعضاء النطاق الحالي (ids —
// نفس المستخدمين اللي التقرير مبني عليهم) موجودين فيها، عشان قائمة
// "اسم الفرع" فى مودال الطباعة تفضل مقصورة على الفروع التابعة للمستخدم.
export async function fetchBranchesForUserIds(ids: string[]): Promise<Branch[]> {
  if (ids.length === 0) return [];
  const result = await dalRead(
    `monthlyClosing:printBranches:${ids.slice().sort().join(',')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('user_branch_roles')
        .select('branch:branch_id(id, name, is_active, created_at, is_headquarters)', { count: 'exact' })
        .in('user_id', ids).order('id').range(from, to));
      const rows = (data || []) as unknown as { branch: Branch | null }[];
      const map = new Map<string, Branch>();
      rows.forEach((r) => {
        if (r.branch && r.branch.is_active !== false) map.set(r.branch.id, r.branch);
      });
      return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    },
    { emptyValue: [] as Branch[] },
  );
  return result.data;
}

export async function fetchUsersByIds(ids: string[]): Promise<BasicUser[]> {
  const result = await dalRead(
    `monthlyClosing:usersByIds:${ids.slice().sort().join(',')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, role, manager_id, target, is_active, deleted_at, created_at', { count: 'exact' })
        .in('id', ids).order('id').range(from, to));
      return (data || []) as BasicUser[];
    },
    { emptyValue: [] as BasicUser[] },
  );
  return result.data;
}

export async function fetchMonthPayments(monthStr: string): Promise<any[]> {
  const result = await dalRead(
    `monthlyClosing:monthPayments:closing-v1:${monthStr}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('closing_payments')
        .select(`
          id, amount, paid_at,
          installment:installment_id (
            installment_number, is_first,
            policy:policy_id (
              policy_number, owner_id, assignment_group_id,
              customer:customer_id ( name )
            )
          )
        `, { count: 'exact' })
        .eq('accounting_month', monthStr)
        .eq('is_cancelled', false).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export function filterPaymentsByOwnerIds(paymentsRaw: any[], ids: string[]): PaymentRow[] {
  return paymentsRaw.filter((p: any) => ids.includes(p.installment?.policy?.owner_id)) as PaymentRow[];
}

/**
 * أول شهر ظهر فيه شغل فعلي للمستخدم (قسط سنة أولى أو تحصيل تجديد)،
 * مع استبعاد المدفوعات الملغاة. نستخدمه لتحديد المستخدم الذي بدأ شغله
 * لأول مرة في شهر التقفيل حتى لو أُنشئ حسابه قبل ذلك.
 */
export async function fetchFirstWorkMonthByOwnerIds(ownerIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (ownerIds.length === 0) return result;

  const dataResult = await dalRead(
    `monthlyClosing:firstWorkMonth:closing-v1:${ownerIds.slice().sort().join(',')}`,
    async () => {
      const [year1, renewal] = await Promise.all([
        fetchAllRows((from, to) => supabase
          .from('closing_payments')
          .select('payment_month:accounting_month, installment:installment_id(policy:policy_id(owner_id))', { count: 'exact' })
          .eq('is_cancelled', false).order('id').range(from, to)),
        fetchAllRows((from, to) => supabase
          .from('year2_payments')
          .select('payment_month, policy:policy_id(owner_id)', { count: 'exact' })
          .eq('is_cancelled', false).order('id').range(from, to)),
      ]);
      return { year1, renewal };
    },
    { emptyValue: { year1: [] as any[], renewal: [] as any[] } },
  );

  const consider = (ownerId: unknown, month: unknown) => {
    if (typeof ownerId !== 'string' || !ownerIds.includes(ownerId) || typeof month !== 'string') return;
    const previous = result.get(ownerId);
    if (!previous || month < previous) result.set(ownerId, month);
  };
  dataResult.data.year1.forEach((row: any) => consider(row.installment?.policy?.owner_id, row.payment_month));
  dataResult.data.renewal.forEach((row: any) => consider(row.policy?.owner_id, row.payment_month));
  return result;
}

export async function closeMonth(monthStr: string, userId: string) {
  const { error } = await supabase.from('monthly_closings').insert({
    month: monthStr, closed_by_user_id: userId, is_open: false,
  });
  if (error?.code === '23505') {
    const { data, error: updateError } = await supabase.from('monthly_closings')
      .update({ is_open: false, opened_at: null, opened_by_user_id: null })
      .eq('month', monthStr).select('id');
    if (updateError) throw updateError;
    if (!data?.length) throw new Error('لم يتم تحديث الإقفال؛ حدّث البيانات وراجع صلاحياتك ثم أعد المحاولة.');
  } else if (error) {
    throw error;
  }
  await supabase.rpc('log_activity', { p_action: 'month_close', p_entity_type: 'monthly_closing' });
}

export async function openMonth(monthStr: string, userId: string) {
  const { error } = await supabase.from('monthly_closings')
    .update({ is_open: true, opened_at: new Date().toISOString(), opened_by_user_id: userId })
    .eq('month', monthStr);
  if (error) throw error;
  await supabase.rpc('log_activity', { p_action: 'month_open', p_entity_type: 'monthly_closing' });
}

/** Separate administrative assignments of the same general supervisor. */
export async function fetchGeneralSupervisorAssignments(userId: string, branchId: string, month: string) {
  const { data, error } = await supabase.from('user_branch_roles')
    .select('assignment_group_id, assignment_name')
    .eq('user_id', userId).eq('branch_id', branchId).eq('role', 'general_supervisor')
    .lte('valid_from_month', month).or('valid_to_month.is.null,valid_to_month.gt.' + month)
    .order('valid_from_month', { ascending: true }).order('assignment_group_id');
  if (error) throw error;
  const assignments = (data || []) as { assignment_group_id: string; assignment_name: string | null }[];
  if (assignments.length === 0) return [];
  return Promise.all(assignments.map(async (assignment) => {
    const { data: groups, error: groupError } = await supabase.rpc('get_assignment_group_subtree', {
      p_assignment_group_id: assignment.assignment_group_id, p_as_of_month: month,
    });
    if (groupError) throw groupError;
    const groupIds = (groups || []) as string[];
    if (!groupIds.length) throw new Error('تعذر تحديد نطاق المراقبة العامة');
    const rows = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
      .select('user_id, role, manager_id, assignment_group_id', { count: 'exact' })
      .in('assignment_group_id', groupIds).lte('valid_from_month', month)
      .or('valid_to_month.is.null,valid_to_month.gt.' + month).order('id').range(from, to));
    return { id: assignment.assignment_group_id, name: assignment.assignment_name,
      rows: rows as { user_id: string; role: import('../../../lib/supabase').UserRole; manager_id: string | null; assignment_group_id: string }[] };
  }));
}
