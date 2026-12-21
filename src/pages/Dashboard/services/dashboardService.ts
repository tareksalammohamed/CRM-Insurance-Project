import { fetchAllRows } from '../../../lib/fetchAllRows';
import { supabase } from '../../../lib/supabase';
import { format, startOfMonth } from 'date-fns';
import { dalRead, freshDalRead, readStatusMessage, type DalStatus } from '../../../lib/dataAccessLayer';
import { fetchUserSubtreeIdsBranchAware, fetchUserSubtreeReadBranchAware, fetchBranchRoleMap } from '../../../lib/branchHierarchy';

// ===================================
// كل دوال القراءة هنا بقت تمر من dalRead (طبقة الوصول الموحدة للبيانات):
// أونلاين بترجع بيانات حقيقية وتحفظها فى الكاش، وأوفلاين (أو عند فشل
// الشبكة/تعليقها) بترجع آخر نسخة محفوظة أو شكل فاضٍ متوافق مع النوع بدل
// ما تعلّق الصفحة فى Loading أو تنهار. راجع lib/dataAccessLayer.ts.
// ===================================

// نطاق المستخدم (نفسه + كل من تحته)، فى سياق فرع معيّن (المرحلة 3) لو
// اتمرر branchId، وإلا نفس السلوك القديم العابر للفروع بالظبط.
export async function fetchUserSubtreeIds(userId: string, branchId?: string | null): Promise<string[]> {
  return fetchUserSubtreeIdsBranchAware('dashboard', userId, branchId);
}

/** Preserve whether the hierarchy is live, cached or unavailable. */
export async function fetchDashboardScope(userId: string, branchId?: string | null) {
  return fetchUserSubtreeReadBranchAware('dashboard', userId, branchId);
}

// خريطة role/manager_id الخاصة بنفس الفرع — تُستخدم فى بناء هرم "أداء
// الفريق" داخل dashboardCalculator بدل users.manager_id/users.role العامين.
export const fetchDashboardBranchRoles = (branchId: string | null, userIds: string[]) => fetchBranchRoleMap(branchId, userIds, true);

// Preserve the raw inputs and expose read status so fallback data cannot look freshly verified.
export interface DashboardRawData {
  readStatus?: DalStatus;
  cachedAt?: number | null;
  loadMessage?: string | null;
  customersRes: { data: any[] | null; count: number | null };
  policiesRes: { data: any[] | null };
  installmentsRes: { data: any[] | null };
  paymentsRes: { data: any[] | null };
}

const EMPTY_DASHBOARD_RAW: DashboardRawData = {
  customersRes: { data: [], count: 0 },
  policiesRes: { data: [] },
  installmentsRes: { data: [] },
  paymentsRes: { data: [] },
};

export async function fetchDashboardRawData(userIds: string[], monthStartStr: string, assignmentGroupIds?: string[]): Promise<DashboardRawData> {
  const result = await dalRead<DashboardRawData>(
    `dashboard:raw:closing-v2:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : userIds.slice().sort().join(',')}:${monthStartStr}`,
    async () => {
      const [customersRes, policiesRes, installmentsRes, paymentsRes] = await Promise.all([
        (assignmentGroupIds !== undefined ? supabase.from('customers').select('id', { count: 'exact', head: true }).in('assignment_group_id', assignmentGroupIds) : supabase.from('customers').select('id', { count: 'exact', head: true }).in('owner_id', userIds)),
        fetchAllRows((from, to) => supabase.from('policies').select('id, status, owner_id, assignment_group_id', { count: 'exact' }).in(assignmentGroupIds !== undefined ? 'assignment_group_id' : 'owner_id', assignmentGroupIds !== undefined ? assignmentGroupIds : userIds).order('id').range(from, to)),
        fetchAllRows((from, to) => supabase
          .from('installments')
          .select('id, amount, due_date, status, is_first, policy:policy_id(owner_id, assignment_group_id)', { count: 'exact' })
          .in('status', ['pending', 'overdue']).order('id').range(from, to)),
        fetchAllRows((from, to) => supabase
          .from('closing_payments')
          .select('id, amount, payment_month:accounting_month, is_cancelled, installment:installment_id(is_first, policy:policy_id(owner_id, assignment_group_id))', { count: 'exact' })
          .eq('accounting_month', monthStartStr)
          .eq('is_cancelled', false).order('id').range(from, to)),
      ]);

      if (customersRes.error) throw customersRes.error;

      return {
        customersRes: { data: customersRes.data, count: customersRes.count },
        policiesRes: { data: policiesRes },
        installmentsRes: { data: installmentsRes },
        paymentsRes: { data: paymentsRes },
      };
    },
    { emptyValue: EMPTY_DASHBOARD_RAW },
  );
  return { ...result.data, readStatus: result.status, cachedAt: result.cachedAt, loadMessage: readStatusMessage(result) };
}

export async function fetchTeamUsers(userIds: string[]) {
  const result = await freshDalRead(
    `dashboard:teamUsers:v2:${userIds.slice().sort().join(',')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, role, target, manager_id, is_active, deleted_at', { count: 'exact' })
        .in('id', userIds).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  // نُبقي كل أفراد النطاق داخل البيانات حتى تدخل مدفوعات العضو غير النشط
  // في التجميع التاريخي للمدير، بينما computeTeamPerformance يقرر لاحقًا
  // من يظهر في القائمة (النشط فقط). هذا يجعل صف طارق عند سمر مطابقًا
  // لإجمالي طارق في حسابه دون تغيير قاعدة الحساب.
  return result.data;
}

export async function fetchMonthPayments(monthStartStr: string) {
  const result = await dalRead(
    `dashboard:monthPayments:closing-v1:${monthStartStr}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('closing_payments')
        .select('amount, installment:installment_id(is_first, policy:policy_id(owner_id))', { count: 'exact' })
        .eq('accounting_month', monthStartStr)
        .eq('is_cancelled', false).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchMonthPaymentsWithFirstFlag(monthStartStr: string) {
  return fetchMonthPayments(monthStartStr);
}

export const getCurrentMonthStartStr = () => format(startOfMonth(new Date()), 'yyyy-MM-dd');

// ===================================
// إحصائيات إضافية خاصة بالوكيل فقط (عدد العملاء وعدد الوثائق) — تُجلب فقط
// عند فتح تفاصيل وكيل معيّن داخل الـ Bottom Sheet (Lazy Loading)، وليست جزءًا
// من التحميل الأساسي للوحة التحكم حتى لا تبطئها.
export async function fetchAgentExtraStats(agentId: string): Promise<{ customersCount: number; policiesCount: number }> {
  const result = await dalRead(
    `dashboard:agentExtraStats:${agentId}`,
    async () => {
      const [customersRes, policiesRes] = await Promise.all([
        supabase.from('customers').select('id', { count: 'exact', head: true }).eq('owner_id', agentId),
        supabase.from('policies').select('id', { count: 'exact', head: true }).eq('owner_id', agentId),
      ]);
      if (customersRes.error) throw customersRes.error;
      if (policiesRes.error) throw policiesRes.error;
      return {
        customersCount: customersRes.count || 0,
        policiesCount: policiesRes.count || 0,
      };
    },
    { emptyValue: { customersCount: 0, policiesCount: 0 } },
  );
  return result.data;
}


export interface DashboardAssignment {
  assignment_group_id: string;
  assignment_name: string | null;
  role: string;
  target: number;
  branch_id: string;
  branch?: { name: string } | null;
}

export async function fetchDashboardAssignments(userId: string, monthStartStr: string, branchId?: string | null): Promise<DashboardAssignment[]> {
  const result = await freshDalRead(
    `dashboard:assignments:${userId}:${monthStartStr}:${branchId || 'all'}`,
    async () => {
      let query = supabase.from('user_branch_roles')
        .select('assignment_group_id, assignment_name, role, target, branch_id, branch:branch_id(name)')
        .eq('user_id', userId)
        .lte('valid_from_month', monthStartStr)
        .or(`valid_to_month.is.null,valid_to_month.gt.${monthStartStr}`)
        .order('created_at', { ascending: true });
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as DashboardAssignment[];
    },
    { emptyValue: [] as DashboardAssignment[] },
  );
  return result.data;
}

export async function fetchAssignmentSubtreeIds(assignmentGroupId: string, monthStartStr: string): Promise<string[]> {
  const result = await freshDalRead(
    `dashboard:assignmentSubtree:${assignmentGroupId}:${monthStartStr}`,
    async () => {
      const { data, error } = await supabase.rpc('get_assignment_group_subtree', {
        p_assignment_group_id: assignmentGroupId,
        p_as_of_month: monthStartStr,
      });
      if (error) throw error;
      return (data || []) as string[];
    },
    { emptyValue: [assignmentGroupId] },
  );
  return result.data;
}

export async function fetchDashboardAssignmentTeam(assignmentGroupIds: string[], monthStartStr: string) {
  if (!assignmentGroupIds.length) return [];
  const result = await freshDalRead(
    `dashboard:assignmentTeam:${assignmentGroupIds.slice().sort().join(',')}:${monthStartStr}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
        .select('assignment_group_id, manager_assignment_group_id, role, target, user_id, valid_from_month, valid_to_month, user:user_id(id, name, is_active, deleted_at)')
        .in('assignment_group_id', assignmentGroupIds)
        .lte('valid_from_month', monthStartStr)
        .or(`valid_to_month.is.null,valid_to_month.gt.${monthStartStr}`)
        .order('assignment_group_id').range(from, to));
      return (data || []).map((r: any) => ({
        id: r.assignment_group_id,
        name: r.user?.name || 'بدون اسم',
        role: r.role,
        target: Number(r.target || 0),
        manager_id: r.manager_assignment_group_id,
        is_active: r.user?.is_active ?? true,
        deleted_at: r.user?.deleted_at ?? null,
      }));
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}
