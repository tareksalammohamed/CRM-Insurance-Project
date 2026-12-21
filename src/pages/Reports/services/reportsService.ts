import { fetchAllRows } from '../../../lib/fetchAllRows';
import { customerRequestStatus } from '../../../lib/customerRequestStatus';
import { supabase } from '../../../lib/supabase';
import { createAssignmentScope, createAssignmentGroupScopeKey, filterByAssignmentGroup, hasEmptyAssignmentScope } from './assignmentScope';
import { format } from 'date-fns';
import { freshDalRead as dalRead } from '../../../lib/dataAccessLayer';
import { fetchUserSubtreeIdsBranchAware, fetchBranchRoleMap } from '../../../lib/branchHierarchy';
import { fetchDailyStatsForUsers } from './activityTargetsService';
import { aggregateEntries } from '../../DailyReports/services/dailyStatsService';
import { computeActivityScore, computeFinalScore, type ActivityTargets, type ActivityScoreResult } from '../business/performanceScoreCalculator';

// Verified, complete reads: a failed source must not become a partial financial summary.

// نطاق المستخدم (هو + كل من تحته)، فى نطاق الفرع الحالي المختار لو موجود
// (BranchProvider العام) — بترجع لنفس السلوك القديم (عابر للفروع) لو
// branchId فاضي، راجع lib/branchHierarchy.ts لتفاصيل التوافق مع الخلف.
export async function fetchUserSubtreeIds(userId: string, branchId: string | null = null, asOfMonth?: string): Promise<string[]> {
  return fetchUserSubtreeIdsBranchAware('reports', userId, branchId, true, asOfMonth);
}

export async function fetchCustomersInRange(userIds: string[], start: Date, end: Date) {
  const result = await dalRead(
    `reports:customersInRange:${userIds.slice().sort().join(',')}:${start.toISOString()}:${end.toISOString()}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('customers')
        .select('id, name, created_at, request_manually_expired, insurance_amount, owner:owner_id(id, name), policies(id, policy_number, premium_amount, sum_assured, status, created_at)', { count: 'exact' })
        .in('owner_id', userIds)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString())
        .order('created_at', { ascending: false }).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export type CustomerRequestFilter = 'all' | 'issuance' | 'with_policy' | 'expired';

// تقرير طلبات التأمين يعتمد على نفس تعريف صفحة العملاء: طلب "في الإصدار"
// هو العميل بلا وثيقة قبل اكتمال 60 يومًا؛ بعد ذلك طلب تالف. "له وثائق" يملك وثيقة واحدة
// على الأقل. نُبقي الفلترة بعد جلب العلاقات حتى يظل التعريف مطابقاً للصفحة الأصلية.
export async function fetchCustomerRequestsReport(
  userIds: string[],
  start: Date,
  end: Date,
  filter: CustomerRequestFilter = 'all',
  assignmentGroupIds?: string[],
) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:customerRequests:v4:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : userIds.slice().sort().join(',')}:${start.toISOString()}:${end.toISOString()}:${filter}`,
    async () => {
      return fetchAllRows((from, to) => supabase.from('customers')
        .select('id, name, created_at, request_manually_expired, insurance_amount, assignment_group_id, owner:owner_id(id, name), policies(id, policy_number, premium_amount, sum_assured, status, created_at)', { count: 'exact' })
        .in(assignmentGroupIds !== undefined ? 'assignment_group_id' : 'owner_id', assignmentGroupIds !== undefined ? assignmentGroupIds : userIds).gte('created_at', start.toISOString()).lte('created_at', end.toISOString())
        .order('created_at', { ascending: false }).order('id').range(from, to));
    },
    { emptyValue: [] as any[] },
  );
  const now = Date.now();
  return result.data.filter(customer => filter === 'all' || customerRequestStatus(customer, now) === filter);
}

export async function fetchPoliciesForOwners(userIds: string[], assignmentGroupIds?: string[]) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:policiesForOwners:${createAssignmentScope(userIds, assignmentGroupIds).cacheKey}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('policies')
        .select('id, policy_number, status, policy_type, start_date, assignment_group_id, customer:customer_id(name), owner:owner_id(name)', { count: 'exact' })
        .in(createAssignmentScope(userIds, assignmentGroupIds).column, createAssignmentScope(userIds, assignmentGroupIds).ids)
        .order('start_date', { ascending: false }).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchPaymentsInRange(start: Date, end: Date, assignmentGroupIds?: string[]) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:paymentsInRange:closing-v2:${createAssignmentGroupScopeKey(assignmentGroupIds)}:${format(start, 'yyyy-MM-dd')}:${format(end, 'yyyy-MM-dd')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('closing_payments')
        .select(
          'amount, payment_month:accounting_month, installment:installment_id(is_first, policy:policy_id(owner_id, assignment_group_id, policy_number, customer:customer_id(name), owner:owner_id(name)))'
        , { count: 'exact' })
        .gte('accounting_month', format(start, 'yyyy-MM-dd'))
        .lte('accounting_month', format(end, 'yyyy-MM-dd'))
        .eq('is_cancelled', false).order('id').range(from, to));
      return filterByAssignmentGroup(data || [], assignmentGroupIds, (p: any) => p.installment?.policy?.assignment_group_id);
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchAllInstallmentsWithPolicy(assignmentGroupIds?: string[]) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:allInstallmentsWithPolicy:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : 'all'}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('installments')
        .select('id, amount, due_date, status, policy:policy_id(owner_id, assignment_group_id, policy_number, customer:customer_id(name))', { count: 'exact' }).order('id').range(from, to));
      return assignmentGroupIds !== undefined ? (data || []).filter((i: any) => assignmentGroupIds.includes(i.policy?.assignment_group_id)) : data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

// الأقساط "المستحقة" خلال فترة معينة (بحسب تاريخ الاستحقاق due_date) —
// بغض النظر عن حالة السداد أو تاريخ اليوم الحالي، فلو الفترة المختارة فى
// المستقبل هترجع الأقساط المستحقة فيها أصلاً (والمسدد منها هيبقى صفر
// طبيعياً لأنه لسه معندهاش مدفوعات فى جدول payments).
// includeFirst=false (افتراضي، تحصيل الأقساط الدورية فقط): يستبعد أول قسط
// (إنتاج جديد). includeFirst=true (الإجمالي غير المتفصل): يشمل الكل
export async function fetchInstallmentsDueInRange(userIds: string[], start: Date, end: Date, includeFirst = false, assignmentGroupIds?: string[]) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:installmentsDueInRange:${includeFirst ? 'all' : 'recurring'}:${createAssignmentScope(userIds, assignmentGroupIds).cacheKey}:${format(start, 'yyyy-MM-dd')}:${format(end, 'yyyy-MM-dd')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('installments')
        .select(
          'id, amount, due_date, is_first, status, policy:policy_id(owner_id, assignment_group_id, policy_number, customer:customer_id(name), owner:owner_id(name))'
        , { count: 'exact' })
        .gte('due_date', format(start, 'yyyy-MM-dd'))
        .lte('due_date', format(end, 'yyyy-MM-dd')).order('id').range(from, to));
      return (data || []).filter((i: any) => (assignmentGroupIds !== undefined ? assignmentGroupIds.includes(i.policy?.assignment_group_id) : userIds.includes(i.policy?.owner_id)) && (includeFirst || !i.is_first));
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchAgentsForReport(userIds: string[], assignmentGroupIds?: string[], monthStart?: string) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:agentsForReport:v4:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : userIds.slice().sort().join(',')}:${monthStart || 'current'}`,
    async () => {
      if (assignmentGroupIds !== undefined) {
        const rows = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
          .select('assignment_group_id, user_id, target, role, user:user_id(id, name, is_active, deleted_at)', { count: 'exact' })
          .in('assignment_group_id', assignmentGroupIds)
          .in('role', ['agent', 'premium_agent'])
          .lte('valid_from_month', monthStart || format(new Date(), 'yyyy-MM-dd'))
          .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart || format(new Date(), 'yyyy-MM-dd')}`)
          .order('assignment_group_id').range(from, to));
        return (rows || []).filter((r: any) => r.user?.is_active && !r.user?.deleted_at)
          .map((r: any) => ({ id: r.user_id, name: r.user?.name || '', target: Number(r.target || 0) }));
      }
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, target', { count: 'exact' })
        .in('id', userIds)
        .in('role', ['agent', 'premium_agent'])
        .eq('is_active', true)
        .is('deleted_at', null).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchSimplePaymentsInRange(start: Date, end: Date, assignmentGroupIds?: string[]) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:simplePaymentsInRange:closing-v2:${createAssignmentGroupScopeKey(assignmentGroupIds)}:${format(start, 'yyyy-MM-dd')}:${format(end, 'yyyy-MM-dd')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('closing_payments')
        .select('amount, installment:installment_id(policy:policy_id(owner_id, assignment_group_id))', { count: 'exact' })
        .gte('accounting_month', format(start, 'yyyy-MM-dd'))
        .lte('accounting_month', format(end, 'yyyy-MM-dd'))
        .eq('is_cancelled', false).order('id').range(from, to));
      return filterByAssignmentGroup(data || [], assignmentGroupIds, (p: any) => p.installment?.policy?.assignment_group_id);
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

// كل المستخدمين النشطين ضمن مجموعة IDs معينة (بيستخدمها فلتر "اختيار مستخدم
// معين" فى صفحة التقارير — بيرجع الاسم والدرجة الوظيفية عشان تتعرض فى قائمة
// اختيار، بدل ما تكون مقصورة على أدوار بعينها زي fetchUsersByRole)
export async function fetchUsersInSubtree(userIds: string[]) {
  const result = await dalRead(
    `reports:usersInSubtree:v2:${userIds.slice().sort().join(',')}`,
    async () => {
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, role', { count: 'exact' })
        .in('id', userIds)
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('name').order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchSupervisoryPerformanceUsers(userIds: string[], branchId: string | null = null, assignmentGroupIds?: string[], monthStart?: string) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:supervisoryPerformanceUsers:v3:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : userIds.slice().sort().join(',')}:${branchId || 'all'}:${monthStart || 'current'}`,
    async () => {
      if (assignmentGroupIds !== undefined) {
        const rows = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
          .select('assignment_group_id, manager_assignment_group_id, user_id, role, target, user:user_id(id, name, is_active, deleted_at)', { count: 'exact' })
          .in('assignment_group_id', assignmentGroupIds)
          .lte('valid_from_month', monthStart || format(new Date(), 'yyyy-MM-dd'))
          .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart || format(new Date(), 'yyyy-MM-dd')}`)
          .order('assignment_group_id').range(from, to));
        return (rows || []).map((r: any) => ({
          id: r.assignment_group_id,
          name: r.user?.name || '',
          role: r.role,
          manager_id: r.manager_assignment_group_id,
          target: Number(r.target || 0),
          is_active: r.user?.is_active ?? true,
          deleted_at: r.user?.deleted_at ?? null,
          activity_user_id: r.user_id,
        }));
      }
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, role, manager_id, target, is_active, deleted_at', { count: 'exact' })
        .in('id', userIds).order('id').range(from, to));

      const branchRoles = await fetchBranchRoleMap(branchId, userIds, true);
      return (data || []).map((user: any) => {
        const branchRole = branchRoles.get(user.id);
        return branchRole
          ? { ...user, role: branchRole.role, manager_id: branchRole.manager_id }
          : user;
      });
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

export async function fetchUsersByRole(userIds: string[], roles: string[], assignmentGroupIds?: string[], monthStart?: string) {
  if (hasEmptyAssignmentScope(assignmentGroupIds)) return [];
  const result = await dalRead(
    `reports:usersByRole:v4:${assignmentGroupIds !== undefined ? assignmentGroupIds.slice().sort().join(',') : userIds.slice().sort().join(',')}:${roles.slice().sort().join(',')}:${monthStart || 'current'}`,
    async () => {
      if (assignmentGroupIds !== undefined) {
        const rows = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
          .select('assignment_group_id, user_id, target, role, user:user_id(id, name, is_active, deleted_at)', { count: 'exact' })
          .in('assignment_group_id', assignmentGroupIds)
          .in('role', roles)
          .lte('valid_from_month', monthStart || format(new Date(), 'yyyy-MM-dd'))
          .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart || format(new Date(), 'yyyy-MM-dd')}`)
          .order('assignment_group_id').range(from, to));
        return (rows || []).filter((r: any) => r.user?.is_active && !r.user?.deleted_at)
          .map((r: any) => ({ id: r.assignment_group_id, user_id: r.user_id, name: r.user?.name || '', target: Number(r.target || 0), role: r.role }));
      }
      const data = await fetchAllRows((from, to) => supabase
        .from('users')
        .select('id, name, target', { count: 'exact' })
        .in('id', userIds)
        .in('role', roles)
        .eq('is_active', true)
        .is('deleted_at', null).order('id').range(from, to));
      return data || [];
    },
    { emptyValue: [] as any[] },
  );
  return result.data;
}

// نجيب أداء كل قائد (رئيس مجموعة/مراقب) ضمن قائمة معينة، بما فى ذلك "التقييم
// الشامل" المدمج لكامل نطاقه: نسبة تحقيق هدفه المالي (target الخاص به) +
// درجة نشاط كل الوكلاء تحته (إجمالي daily_agent_stats لنطاقه كله، بنفس
// معادلة تقييم الوكيل الفردي بالظبط — راجع performanceScoreCalculator).
// ملاحظة أداء: الاستعلام عن المدفوعات لنفس الفترة الزمنية كان يتكرر داخل كل تكرار
// من الحلقة رغم أنه نفس الاستعلام بالضبط في كل مرة — تم رفعه خارج الحلقة ليُنفَّذ مرة واحدة فقط
// (تحسين أداء بحت، لا يغيّر أي نتيجة لأن نفس بيانات المدفوعات تُستخدم للتصفية بعدها).
export async function fetchLeadersPerformance(
  leaders: { id: string; user_id?: string; name: string; target?: number | null }[],
  start: Date,
  end: Date,
  branchId: string | null = null,
  activityTargets?: ActivityTargets,
  assignmentScoped = false,
  monthStart?: string,
  scopeAssignmentIds?: string[],
): Promise<{
  id: string; name: string; count: number; achieved: number; target: number;
  finalScore: number; financialRate: number; activityScore: number | null; financialOnly: boolean;
  ratingLabel: string; ratingColorClass: string; activity: ActivityScoreResult;
}[]> {
  const performanceMonth = monthStart || format(start, 'yyyy-MM-dd');
  const payments = await fetchSimplePaymentsInRange(start, end, assignmentScoped ? (scopeAssignmentIds ?? leaders.map((l: any) => l.id)) : undefined);
  const performance: {
    id: string; name: string; count: number; achieved: number; target: number;
    finalScore: number; financialRate: number; activityScore: number | null; financialOnly: boolean;
    ratingLabel: string; ratingColorClass: string; activity: ActivityScoreResult;
  }[] = [];

  for (const leader of leaders) {
    const teamAssignmentIds = assignmentScoped ? await fetchReportAssignmentSubtree(leader.id, performanceMonth) : [];
    const teamIds = assignmentScoped ? await fetchUsersForAssignmentGroups(teamAssignmentIds, performanceMonth) : await fetchUserSubtreeIds(leader.id, branchId);
    // عدد الإيجنت الظاهر بجانب رئيس المجموعة يجب أن يعكس الإيجنت
    // التشغيليين فقط، لا المستخدمين المحذوفين أو غير النشطين الموجودين
    // داخل الشجرة التاريخية.
    const activeAgents = assignmentScoped ? await fetchUsersByRole(teamIds, ['agent', 'premium_agent'], teamAssignmentIds, performanceMonth) : await fetchUsersByRole(teamIds, ['agent', 'premium_agent']);

    const achieved = payments
      .filter((p: any) => assignmentScoped ? teamAssignmentIds.includes(p.installment?.policy?.assignment_group_id) : teamIds.includes(p.installment?.policy?.owner_id))
      .reduce((sum: number, p: any) => sum + Number(p.amount), 0);

    const target = leader.target || 0;
    const financialRate = target > 0 ? Math.round((achieved / target) * 100) : 0;

    // نشاط كامل النطاق (هو + كل مرؤوسيه) خلال نفس الفترة — نفس معادلة
    // درجة الوكيل الفردي، لكن على إجمالي مجمّع بدل صف فردي
    const dailyStats = await fetchDailyStatsForUsers(teamIds, start, end);
    const activity = computeActivityScore(aggregateEntries(dailyStats), activityTargets);
    const scoreResult = computeFinalScore(financialRate, activity);

    performance.push({
      id: leader.id,
      name: leader.name,
      count: activeAgents.length,
      achieved,
      target,
      finalScore: scoreResult.finalScore,
      financialRate: scoreResult.financialRate,
      activityScore: scoreResult.activityScore,
      financialOnly: scoreResult.financialOnly,
      ratingLabel: scoreResult.ratingLabel,
      ratingColorClass: scoreResult.ratingColorClass,
      activity,
    });
  }

  return performance;
}


export interface ReportAssignment {
  assignment_group_id: string;
  assignment_name: string | null;
  role: string;
  target: number;
  branch_id: string;
  branch?: { name: string } | null;
}

export async function fetchReportAssignments(userId: string, monthStart: string, branchId?: string | null): Promise<ReportAssignment[]> {
  let query = supabase.from('user_branch_roles')
    .select('assignment_group_id, assignment_name, role, target, branch_id, branch:branch_id(name)')
    .eq('user_id', userId)
    .lte('valid_from_month', monthStart)
    .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart}`)
    .order('created_at', { ascending: true });
  if (branchId) query = query.eq('branch_id', branchId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as unknown as ReportAssignment[];
}

export async function fetchReportAssignmentSubtree(assignmentGroupId: string, monthStart: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_assignment_group_subtree', {
    p_assignment_group_id: assignmentGroupId,
    p_as_of_month: monthStart,
  });
  if (error) throw error;
  return (data || []) as string[];
}

export async function fetchUsersForAssignmentGroups(assignmentGroupIds: string[], monthStart: string): Promise<string[]> {
  if (!assignmentGroupIds.length) return [];
  const rows = await fetchAllRows((from, to) => supabase.from('user_branch_roles')
    .select('user_id', { count: 'exact' })
    .in('assignment_group_id', assignmentGroupIds)
    .lte('valid_from_month', monthStart)
    .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart}`)
    .order('user_id').range(from, to));
  return Array.from(new Set((rows || []).map((r: any) => r.user_id)));
}

