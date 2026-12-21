import { supabase } from '../../../lib/supabase';
import { dalRead, readStatusMessage } from '../../../lib/dataAccessLayer';
import { fetchUserSubtreeIds, fetchReportAssignmentSubtree, fetchUsersForAssignmentGroups } from './reportsService';
import { computePerformanceTrend, trendMonths, type TrendPayment } from '../business/performanceTrend';

export async function fetchPerformanceTrend(userId: string, branchId: string | null, selectedUserId: string, now = new Date(), rootAssignmentIds: string[] = []) {
  const months = trendMonths(now);
  const start = `${months[0].month}-01`;
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-01`;
  const result = await dalRead(`reports:trend:v2:closing-v1:${userId}:${branchId ?? 'none'}:${selectedUserId}:${rootAssignmentIds.slice().sort().join(',')}:${start}`, async () => {
    const base = await fetchUserSubtreeIds(userId, branchId);
    const assignmentGroupIds = rootAssignmentIds.length
      ? Array.from(new Set((await Promise.all(rootAssignmentIds.map(id => fetchReportAssignmentSubtree(id, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`)))).flat()))
      : undefined;
    const assignmentUsers = assignmentGroupIds !== undefined ? await fetchUsersForAssignmentGroups(assignmentGroupIds, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`) : base;
    const userIds = selectedUserId ? (await fetchUserSubtreeIds(selectedUserId, branchId)).filter(id => assignmentUsers.includes(id)) : assignmentUsers;
    const rows: TrendPayment[] = [];
    if (userIds.length && assignmentGroupIds?.length !== 0) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('closing_payments')
          .select('id, amount, payment_month:accounting_month, installment:installment_id!inner(is_first, policy:policy_id!inner(owner_id, assignment_group_id))')
          .in('installment.policy.owner_id', userIds)
          .gte('accounting_month', start)
          .gte('accounting_month', start).lt('accounting_month', endKey)
          .eq('is_cancelled', false).order('id').range(offset, offset + 499);
        if (error) throw error;
        const filtered = assignmentGroupIds !== undefined ? (data || []).filter((p: any) => assignmentGroupIds.includes(p.installment?.policy?.assignment_group_id)) : (data || []);
        rows.push(...filtered as unknown as TrendPayment[]);
        if (!data || data.length < 500) break;
      }
    }
    return computePerformanceTrend(rows, userIds, now);
  }, { emptyValue: months });
  return { rows: result.data, status: result.status, message: readStatusMessage(result) };
}
