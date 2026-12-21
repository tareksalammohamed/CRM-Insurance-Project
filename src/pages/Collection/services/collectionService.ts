import { supabase, type User, type UserRole } from '../../../lib/supabase';
import { format, startOfMonth, endOfMonth, subMonths, startOfDay, endOfDay, parseISO, isValid } from 'date-fns';
import type { QuickFilter, SubType, InstallmentWithRelations, OwnerFilter } from '../types';
import {
  fetchInstallmentsByPolicyId, payInstallment, cancelInstallmentPayment,
} from '../../../features/installments/installmentsService';
import { dalRead, readStatusMessage } from '../../../lib/dataAccessLayer';
import { fetchUserSubtreeIdsBranchAware, fetchBranchAssignmentGroupIdsAtMonth } from '../../../lib/branchHierarchy';
import { classifyYear2Status } from '../year2/year2CollectionService';


export interface FetchInstallmentsParams {
  quickFilter: QuickFilter;
  subType: SubType;
  ownerFilter: OwnerFilter;
  page: number;
  searchQuery: string;
  // الفرع الحالي المختار (BranchProvider العام) — فاضي/null يعني بدون فلترة
  // إضافية (السلوك القديم، معتمد على RLS بس)
  branchId?: string | null;
  // شهر لوحة التحكم المطلوب عرضه في drill-down؛ غياب القيمة يعني الشهر الحالي.
  monthStart?: string | null;
}

// ===================================
// فريق المستخدم الحالي — لملء فلتر "الفريق" بأسماء حقيقية
// ===================================
// نفس الدالة المستخدمة أصلاً فى صفحة العملاء (fetchAgentsForCurrentUser):
// بترجع المستخدم نفسه + كل من هو تحته فى الهيكل الإداري فقط، فى نطاق الفرع
// الحالي المختار لو موجود (get_user_subtree_branch_aware)، عشان كل درجة
// وظيفية تفلتر بأسماء فريقها الفعلي فقط (رئيس مجموعة يشوف وكلاءه، مراقب
// يشوف رؤساء مجموعاته، مدير تطوير يشوف كل من تحته... إلخ) بدل قائمة ثابتة
// من الأدوار تشمل كل مستخدمي النظام بغض النظر عن الهيكل.
export async function fetchTeamForCurrentUser(user: User, branchId: string | null = null): Promise<{ id: string; name: string; role: UserRole; is_active: boolean }[]> {
  if (user.role === 'agent' || user.role === 'premium_agent') {
    return [];
  }

  const result = await dalRead(
    `collection:team:${user.id}:${branchId ?? 'none'}`,
    async () => {
      const allIds = await fetchUserSubtreeIdsBranchAware('collection', user.id, branchId);

      // ملحوظة: من غير فلترة is_active — لازم يظهروا فى فلتر "الفريق" حتى لو
      // غير نشطين، عشان يقدر رئيس المجموعة/المراقب يشوف تحصيلاتهم القديمة
      const { data, error } = await supabase
        .from('users')
        .select('id, name, role, is_active')
        .in('id', allIds)
        .order('name');

      if (error) throw error;

      return [...(data || [])].sort((a, b) => {
        if (a.id === user.id) return -1;
        if (b.id === user.id) return 1;
        // النشطين أولاً، ثم الغير نشطين فى الآخر
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return a.name.localeCompare(b.name, 'ar');
      });
    },
    { emptyValue: [] as { id: string; name: string; role: UserRole; is_active: boolean }[] },
  );
  return result.data;
}

export interface FetchInstallmentsResult {
  loadMessage?: string | null;
  installments: InstallmentWithRelations[];
  totalCount: number;
  totalPages: number;
}

const EMPTY_INSTALLMENTS_RESULT: FetchInstallmentsResult = { installments: [], totalCount: 0, totalPages: 1 };

export async function fetchInstallments({ quickFilter, subType, ownerFilter, page, searchQuery, branchId = null, monthStart = null }: FetchInstallmentsParams): Promise<FetchInstallmentsResult> {
  const cacheKey = `collection:installments:closing-v1:${quickFilter}:${subType}:${ownerFilter}:${page}:${searchQuery.trim()}:${branchId ?? 'none'}:${monthStart ?? 'current'}`;

  const result = await dalRead(
    cacheKey,
    async () => {
      return         fetchInstallmentsOnline({ quickFilter, subType, ownerFilter, page, searchQuery, branchId, monthStart });
    },
    { emptyValue: EMPTY_INSTALLMENTS_RESULT },
  );
  return { ...result.data, loadMessage: readStatusMessage(result) };
}

async function fetchInstallmentsOnline({ quickFilter, subType, ownerFilter, page, searchQuery, branchId = null, monthStart: monthStartParam = null }: FetchInstallmentsParams): Promise<FetchInstallmentsResult> {
  const requestedMonth = monthStartParam ? parseISO(monthStartParam) : new Date();
  const month = format(startOfMonth(isValid(requestedMonth) ? requestedMonth : new Date()), 'yyyy-MM-dd');
  // One RLS-protected read returns ten complete display groups and exact totals.
  const { data, error } = await supabase.rpc('get_collection_page', {
    p_filter: quickFilter,
    p_sub_type: subType,
    p_page: page,
    p_search: searchQuery.trim(),
    p_branch_id: branchId,
    p_owner_id: ownerFilter === 'all' ? null : ownerFilter,
    p_month: month,
  });
  if (error) throw error;
  return data as FetchInstallmentsResult;
}

// ===================================
// بطاقات الإحصائيات السريعة أعلى الصفحة — قراءة فقط، لا تدخل في أي حساب
// تارجت أو محقق، وتخص السنة الأولى فقط (نفس فصل السنة الثانية القائم أصلاً)
// ===================================
export interface CollectionQuickStats {
  readStatus?: import('../../../lib/dataAccessLayer').DalStatus;
  loadMessage?: string | null;
  // "المستحق" — إجمالي الأقساط المستحقة (status='pending') خلال الشهر الحالي
  // بالكامل، بنفس منطق فلتر "الشهر" السريع أعلاه تماماً (بدون subType)،
  // وليس مستحقات اليوم فقط كما كانت سابقاً.
  dueMonthAmount: number;
  dueMonthCount: number;
  // "إجمالي المستحق" — كل الأقساط التي تاريخ استحقاقها خلال الشهر الحالي
  // بغض النظر عن حالتها (سواء لسه معلّقة/متأخرة أو تم سدادها بالفعل)، أي
  // dueMonthAmount نفسه + ما تم سداده فعلاً من أقساط هذا الشهر. تُستخدم
  // لعرض "المستحق X من إجمالي Y" أسفل بطاقة "المستحق".
  totalDueMonthAmount: number;
  collectedTodayAmount: number;
  collectedTodayCount: number;
  // "إجمالي المسدد خلال الشهر الحالي" — قيمة الأقساط التي تم سدادها فعلياً
  // خلال الشهر الحالي (حسب payment_month)، بنفس منطق فلتر "تم السداد" تماماً.
  collectedMonthAmount: number;
  // مؤشرات تذكيرية لتحصيلات السنة الثانية وما بعدها — مستقلة عن السنة الأولى.
  year2EligiblePoliciesCount: number;
  // نفس تصنيف شاشة السنة الثانية نفسها: مستحق + متأخر = يحتاج تحصيل.
  // مؤشرات عرض/تذكير فقط ولا تدخل في أي تارجت أو محقق.
  year2DuePoliciesCount: number;
  year2OverduePoliciesCount: number;
  year2AttentionPoliciesCount: number;
  year2CollectedMonthAmount: number;
  year2CollectedMonthCount: number;
  year2TotalCollectedAmount: number;
}

const EMPTY_COLLECTION_QUICK_STATS: CollectionQuickStats = {
  dueMonthAmount: 0,
  dueMonthCount: 0,
  totalDueMonthAmount: 0,
  collectedTodayAmount: 0,
  collectedTodayCount: 0,
  collectedMonthAmount: 0,
  year2EligiblePoliciesCount: 0,
  year2DuePoliciesCount: 0,
  year2OverduePoliciesCount: 0,
  year2AttentionPoliciesCount: 0,
  year2CollectedMonthAmount: 0,
  year2CollectedMonthCount: 0,
  year2TotalCollectedAmount: 0,
};

export async function fetchCollectionQuickStats(branchId: string | null = null, reportingMonth: string | null = null): Promise<CollectionQuickStats> {
  const now = new Date();
  const referenceMonth = reportingMonth ? parseISO(reportingMonth) : now;
  const monthStart = startOfMonth(referenceMonth);
  const monthEnd = endOfMonth(referenceMonth);
  const monthStartStr = format(monthStart, 'yyyy-MM-dd');
  const monthEndStr = format(monthEnd, 'yyyy-MM-dd');
  const dayStartIso = startOfDay(now).toISOString();
  const dayEndIso   = endOfDay(now).toISOString();

  const result = await dalRead(
    `collection:quickStats:closing-v2:${monthStartStr}:${format(now, 'yyyy-MM-dd')}:${branchId ?? 'none'}`,
    async () => {
      // Branch ownership is evaluated from the assignment version active in
      // the selected accounting month, not mutable policies.branch_id.
      const branchAssignmentIds = branchId
        ? await fetchBranchAssignmentGroupIdsAtMonth(branchId, monthStartStr)
        : null;
      const branchAssignmentSet = branchAssignmentIds ? new Set(branchAssignmentIds) : null;
      const currentMonthStart = format(startOfMonth(now), 'yyyy-MM-dd');
      const todayBranchAssignmentIds = branchId && currentMonthStart !== monthStartStr
        ? await fetchBranchAssignmentGroupIdsAtMonth(branchId, currentMonthStart)
        : branchAssignmentIds;
      const todayBranchAssignmentSet = todayBranchAssignmentIds ? new Set(todayBranchAssignmentIds) : null;
      const installmentsBranchSelect = branchId ? ', policy:policy_id!inner(assignment_group_id,status)' : ', policy:policy_id!inner(status)';
      const paymentsBranchSelect = branchId ? ', installment:installment_id!inner(policy:policy_id!inner(assignment_group_id,status))' : ', installment:installment_id!inner(policy:policy_id!inner(status))';
      const matchesBranch = (row: any, path: 'policy' | 'installment', assignmentSet = branchAssignmentSet): boolean => {
        if (!branchId) return true;
        const groupId = path === 'policy' ? row.policy?.assignment_group_id : row.installment?.policy?.assignment_group_id;
        return !!groupId && !!assignmentSet?.has(groupId);
      };

      let year2PoliciesQuery = supabase
        .from('policies')
        .select('id, start_date, assignment_group_id')
        .eq('status', 'active')
        .lte('start_date', format(subMonths(now, 12), 'yyyy-MM-dd'));
      if (branchId) year2PoliciesQuery = todayBranchAssignmentIds?.length
        ? year2PoliciesQuery.in('assignment_group_id', todayBranchAssignmentIds)
        : year2PoliciesQuery.eq('id', '00000000-0000-0000-0000-000000000000');

      let year2PaymentsQuery = supabase
        .from('year2_payments')
        .select('policy_id, amount, payment_month, policy:policy_id!inner(start_date,status,assignment_group_id)')
        .eq('is_cancelled', false)
        .eq('policy.status', 'active')
        .lte('policy.start_date', format(subMonths(now, 12), 'yyyy-MM-dd'));
      if (branchId) year2PaymentsQuery = todayBranchAssignmentIds?.length
        ? year2PaymentsQuery.in('policy.assignment_group_id', todayBranchAssignmentIds)
        : year2PaymentsQuery.eq('policy.id', '00000000-0000-0000-0000-000000000000');

      const [dueRes, totalDueRes, collectedRes, collectedMonthRes, year2PoliciesRes, year2PaymentsRes] = await Promise.all([
        // نفس منطق فلتر "الشهر" السريع بالضبط: status='pending' وتاريخ الاستحقاق
        // خلال الشهر الحالي بالكامل (إنتاج جديد + تحصيل دوري معاً)
        supabase
          .from('installments')
          .select(`amount${installmentsBranchSelect}`)
          .eq('status', 'pending')
          .eq('policy.status', 'active')
          .gte('due_date', monthStartStr)
          .lte('due_date', monthEndStr),
        // نفس النطاق الزمني لكن بدون فلتر الحالة — كل قسط تاريخ استحقاقه هذا
        // الشهر سواء اتسدد أو لسه، عشان نحسب "إجمالي المستحق" الكلي للشهر
        supabase
          .from('installments')
          .select(`amount${installmentsBranchSelect}`)
          .eq('policy.status', 'active')
          .gte('due_date', monthStartStr)
          .lte('due_date', monthEndStr),
        supabase
          .from('payments')
          .select(`amount${paymentsBranchSelect}`)
          .eq('is_cancelled', false)
          .eq('installment.policy.status', 'active')
          .gte('paid_at', dayStartIso)
          .lte('paid_at', dayEndIso),
        // نفس منطق فلتر "تم السداد" بالضبط: مسدد فعلياً خلال الشهر الحالي حسب
        // تاريخ السداد الفعلي (payment_month) وليس تاريخ الاستحقاق
        supabase
          .from('closing_payments')
          .select(`amount${paymentsBranchSelect}`)
          .eq('is_cancelled', false)
          .eq('installment.policy.status', 'active')
          .eq('accounting_month', monthStartStr),
        year2PoliciesQuery,
        year2PaymentsQuery,
      ]);

      if (dueRes.error) throw dueRes.error;
      if (totalDueRes.error) throw totalDueRes.error;
      if (collectedRes.error) throw collectedRes.error;
      if (collectedMonthRes.error) throw collectedMonthRes.error;
      if (year2PoliciesRes.error) throw year2PoliciesRes.error;
      if (year2PaymentsRes.error) throw year2PaymentsRes.error;

      const dueRows = (dueRes.data || []).filter((r: any) => matchesBranch(r, 'policy'));
      const totalDueRows = (totalDueRes.data || []).filter((r: any) => matchesBranch(r, 'policy'));
      const collectedRows = (collectedRes.data || []).filter((r: any) => matchesBranch(r, 'installment', todayBranchAssignmentSet));
      const collectedMonthRows = (collectedMonthRes.data || []).filter((r: any) => matchesBranch(r, 'installment'));

      const dueMonthAmount = dueRows.reduce((sum, r: any) => sum + Number(r.amount), 0);
      const totalDueMonthAmount = totalDueRows.reduce((sum, r: any) => sum + Number(r.amount), 0);
      const collectedTodayAmount = collectedRows.reduce((sum, r: any) => sum + Number(r.amount), 0);
      const collectedMonthAmount = collectedMonthRows.reduce((sum, r: any) => sum + Number(r.amount), 0);
      const year2CollectedMonthRows = (year2PaymentsRes.data || []) as any[];
      const year2CollectedMonthRowsForCurrentMonth = year2CollectedMonthRows.filter(
        (row) => row.payment_month === format(startOfMonth(now), 'yyyy-MM-dd'),
      );
      const year2CollectedMonthAmount = year2CollectedMonthRowsForCurrentMonth.reduce((sum, r) => sum + Number(r.amount), 0);
      const year2TotalCollectedAmount = year2CollectedMonthRows.reduce((sum, r) => sum + Number(r.amount), 0);

      // تنبيه السنة الثانية مبني على نفس classifier المستخدم في شاشة السنة
      // الثانية نفسها. لا ننشئ "أقساط" افتراضية ولا نغيّر أي قاعدة حسابية.
      const lastPaidMonthByPolicy = new Map<string, string>();
      for (const row of year2CollectedMonthRows) {
        const policyId = String(row.policy_id || '');
        if (!policyId) continue;
        const current = lastPaidMonthByPolicy.get(policyId);
        if (!current || row.payment_month > current) {
          lastPaidMonthByPolicy.set(policyId, row.payment_month);
        }
      }

      let year2DuePoliciesCount = 0;
      let year2OverduePoliciesCount = 0;
      for (const policy of (year2PoliciesRes.data || []) as Array<{ id: string; start_date: string }>) {
        const status = classifyYear2Status(
          policy.start_date,
          lastPaidMonthByPolicy.get(policy.id) ?? null,
          now,
        );
        if (status === 'month') year2DuePoliciesCount += 1;
        if (status === 'overdue') year2OverduePoliciesCount += 1;
      }
      const year2AttentionPoliciesCount = year2DuePoliciesCount + year2OverduePoliciesCount;

      return {
        dueMonthAmount,
        dueMonthCount: dueRows.length,
        totalDueMonthAmount,
        collectedTodayAmount,
        collectedTodayCount: collectedRows.length,
        collectedMonthAmount,
        year2EligiblePoliciesCount: year2PoliciesRes.data?.length || 0,
        year2DuePoliciesCount,
        year2OverduePoliciesCount,
        year2AttentionPoliciesCount,
        year2CollectedMonthAmount,
        year2CollectedMonthCount: year2CollectedMonthRowsForCurrentMonth.length,
        year2TotalCollectedAmount,
      };
    },
    { emptyValue: EMPTY_COLLECTION_QUICK_STATS },
  );
  return { ...result.data, readStatus: result.status, loadMessage: readStatusMessage(result) };
}

// ===================================
// تحميل أقساط وثيقة معينة (مودال) — يفوّض مباشرة لنفس الدالة المشتركة
// المستخدمة فى صفحة تفاصيل الوثيقة وصفحة العملاء (بدون تكرار الاستعلام)
// ===================================
export async function fetchPolicyInstallments(policyId: string) {
  return fetchInstallmentsByPolicyId(policyId, true);
}

// ===================================
// تسجيل السداد وإلغاء السداد — مصدر واحد مشترك مع صفحة تفاصيل الوثيقة
// وصفحة العملاء (راجع src/features/installments/installmentsService.ts
// لنفس منطق العمل بالضبط، شامل إصلاح الوثائق القديمة)
// ===================================
export const processPayment = payInstallment;
export const cancelPayment = cancelInstallmentPayment;
