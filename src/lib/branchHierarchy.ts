import { pendingRead } from './pendingRead';
import { fetchAllRows } from './fetchAllRows';
import { supabase } from './supabase';
import { dalRead, freshDalRead, type DalResult } from './dataAccessLayer';
import type { UserRole } from './supabase';

// ===================================
// المرحلة الثالثة من دعم "تعدد الفروع" — Helper مشترك واحد تستخدمه كل
// الحاسبات/الخدمات (إقفال الشهر، الإلغاءات، لوحة التحكم، الهيكل التنظيمي،
// التقارير اليومية) بدل ما كل صفحة تكرر نفس منطق القراءة من
// get_user_subtree_branch_aware و user_branch_roles.
//
// مبدأ التوافق مع الخلف: أي استدعاء بـ branchId = null/undefined بيرجع
// بالظبط نفس سلوك ما قبل هذه المرحلة (الهرم القديم المعتمد على
// users.manager_id عبر get_user_subtree الأصلية) — راجع migration 054.
// ===================================

export interface BranchRoleInfo {
  role: UserRole;
  manager_id: string | null;
}

/**
 * "نطاق" المستخدم (هو نفسه + كل من تحته) — بيستخدم get_user_subtree_branch_aware
 * عند عدم تحديد branchId، نستخدم get_user_subtree الأصلية مباشرةً للحفاظ
 * على المسار العام العابر للفروع. ولو branchId موجود، بتمشي فى السلسلة
 * بالاعتماد على user_branch_roles الخاصة بنفس الفرع بس.
 */
export async function fetchUserSubtreeReadBranchAware(
  cacheKeyPrefix: string,
  userId: string,
  branchId?: string | null,
  requireFresh = false,
  asOfMonth?: string | null,
): Promise<DalResult<string[]>> {
  const result = await ((requireFresh || !!branchId) ? freshDalRead : dalRead)(
    `${cacheKeyPrefix}:subtree:${userId}:${branchId ?? 'none'}:${asOfMonth ?? 'current'}`,
    async () => {
      const fetchScope = async () => {
        const { data, error } = branchId
          ? asOfMonth
            ? await supabase.rpc('get_user_subtree_branch_aware_at_month', {
                p_user_id: userId,
                p_branch_id: branchId,
                p_as_of_month: asOfMonth,
              })
            : await supabase.rpc('get_user_subtree_branch_aware', {
                user_id: userId,
                branch_id: branchId,
              })
          : await supabase.rpc('get_user_subtree', {
              user_id: userId,
            });
        if (error) throw error;
        return (data as string[]) || [userId];
      };
      return requireFresh ? fetchScope() : pendingRead(`hierarchy:${userId}:${branchId ?? 'none'}:${asOfMonth ?? 'current'}`, fetchScope);
    },
    { emptyValue: [userId] },
  );
  return result;
}

/** Existing array-returning API, with the same cache and fallback behavior. */
export async function fetchUserSubtreeIdsBranchAware(cacheKeyPrefix: string, userId: string, branchId?: string | null, requireFresh = false, asOfMonth?: string | null): Promise<string[]> {
  return (await fetchUserSubtreeReadBranchAware(cacheKeyPrefix, userId, branchId, requireFresh, asOfMonth)).data;
}

/**
 * خريطة (user_id → {role, manager_id}) الخاصة بفرع معيّن بس، من
 * user_branch_roles مباشرة — القراءة متاحة لأي مستخدم مسجّل دخول (راجع
 * user_branch_roles_select_authenticated فى migration 052).
 *
 * لو branchId فاضي (مفيش فرع محدد — الحالة الطبيعية لغالبية المستخدمين
 * اللي عندهم وضع وظيفي واحد بس)، بترجع Map فاضية عمداً: أي كود بيستخدمها
 * لازم يرجع فى هذه الحالة لقراءة role/manager_id العامين من users مباشرة
 * (نفس السلوك القديم تمامًا) بدل الاعتماد على هذه الدالة.
 */
export async function fetchBranchRoleMap(
  branchId: string | null | undefined,
  userIds: string[],
  requireFresh = false,
  asOfMonth?: string | null,
): Promise<Map<string, BranchRoleInfo>> {
  if (!branchId || userIds.length === 0) return new Map();
  const now = new Date();
  const effectiveMonth = asOfMonth ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const result = await ((requireFresh || !!branchId) ? freshDalRead : dalRead)(
    `branchRoleMap:${branchId}:${effectiveMonth}:${userIds.slice().sort().join(',')}`,
    async () => {
      const data = await fetchAllRows((from, to) => {
        let query = supabase.from('user_branch_roles')
          .select('user_id, role, manager_id', { count: 'exact' })
          .eq('branch_id', branchId).in('user_id', userIds);
        query = query.lte('valid_from_month', effectiveMonth).or('valid_to_month.is.null,valid_to_month.gt.' + effectiveMonth);
        return query.order('id').range(from, to);
      });
      return (data || []) as { user_id: string; role: UserRole; manager_id: string | null }[];
    },
    { emptyValue: [] as { user_id: string; role: UserRole; manager_id: string | null }[] },
  );

  return new Map(result.data.map((r) => [r.user_id, { role: r.role, manager_id: r.manager_id }]));
}

export interface BranchAssignmentPeriod {
  assignment_group_id: string;
  valid_from_month: string;
  valid_to_month: string | null;
}

/** Dated branch ownership for assignment groups, used by historical financial views. */
export async function fetchBranchAssignmentPeriods(
  branchId: string,
  startMonth: string,
  endMonth: string,
): Promise<BranchAssignmentPeriod[]> {
  const result = await freshDalRead(
    `branchAssignmentPeriods:${branchId}:${startMonth}:${endMonth}`,
    () => fetchAllRows((from, to) => supabase
      .from('user_branch_roles')
      .select('assignment_group_id, valid_from_month, valid_to_month', { count: 'exact' })
      .eq('branch_id', branchId)
      .lte('valid_from_month', endMonth)
      .or('valid_to_month.is.null,valid_to_month.gt.' + startMonth)
      .order('assignment_group_id')
      .range(from, to)) as Promise<BranchAssignmentPeriod[]>,
    { emptyValue: [] as BranchAssignmentPeriod[] },
  );
  return result.data;
}

export async function fetchBranchAssignmentGroupIdsAtMonth(
  branchId: string,
  monthStart: string,
): Promise<string[]> {
  const result = await freshDalRead(
    `branchAssignmentGroupIds:${branchId}:${monthStart}`,
    async () => {
      const rows = await fetchAllRows((from, to) => supabase
        .from('user_branch_roles')
        .select('assignment_group_id', { count: 'exact' })
        .eq('branch_id', branchId)
        .lte('valid_from_month', monthStart)
        .or('valid_to_month.is.null,valid_to_month.gt.' + monthStart)
        .order('assignment_group_id')
        .range(from, to));
      return Array.from(new Set((rows || []).map((row: any) => row.assignment_group_id).filter(Boolean)));
    },
    { emptyValue: [] as string[] },
  );
  return result.data;
}

export function assignmentBelongsToBranchAtMonth(
  assignmentGroupId: string | null | undefined,
  monthStart: string,
  periods: BranchAssignmentPeriod[],
): boolean {
  if (!assignmentGroupId) return false;
  return periods.some((period) =>
    period.assignment_group_id === assignmentGroupId &&
    period.valid_from_month <= monthStart &&
    (!period.valid_to_month || period.valid_to_month > monthStart)
  );
}
