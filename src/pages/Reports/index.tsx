import { useOperationalMonth } from '../../features/closingExtensions/useOperationalMonth';
import { OperationalMonthNotice } from '../../features/closingExtensions/OperationalMonthNotice';
import { FilterPicker } from '../../components/forms/FilterPicker';
import { useRequestGuard } from '../../hooks/useRequestGuard';
import { LoadNotice } from '../../components/feedback/LoadNotice';
import { PerformanceTrend } from './components/PerformanceTrend';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useBranchContext } from '../../lib/branchContext';
import { useReconnectRefetch } from '../../hooks/useReconnectRefetch';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import {
  Printer, Users, FileText, TrendingUp, Wallet, AlertTriangle,
  UserCheck, Users2, ShieldCheck, XCircle, RefreshCw, Layers,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, startOfYear, endOfYear } from 'date-fns';
import { ar } from 'date-fns/locale';

import { PageHeader } from '../../components/layout/PageHeader';
import { SaveAsImageButton } from '../../components/ui/SaveAsImageButton';
import { printWithTitle } from '../../lib/printWithTitle';
import { ROLE_LABELS } from '../../lib/supabase';
import type { ReportType, DateRange } from './types';
import {
  fetchUserSubtreeIds, fetchCustomerRequestsReport, fetchPoliciesForOwners, fetchPaymentsInRange,
  type CustomerRequestFilter,
  fetchAllInstallmentsWithPolicy, fetchAgentsForReport, fetchSimplePaymentsInRange,
  fetchUsersByRole, fetchLeadersPerformance, fetchInstallmentsDueInRange, fetchUsersInSubtree,
  fetchSupervisoryPerformanceUsers, fetchReportAssignments, fetchReportAssignmentSubtree, fetchUsersForAssignmentGroups,
} from './services/reportsService';
import {
  fetchActivityTargets, fetchDailyStatsForUsers,
} from './services/activityTargetsService';
import type { ActivityTargets } from './business/performanceScoreCalculator';
import {
  formatCurrency, computeCustomersReport, computePoliciesReport, computeProductionReport,
  computeCollectionReport, computeOverdueReport, computeAgentsReport,
  computeTeamPerformanceReport, computeCancellationsReport,
} from './business/reportsCalculator';
import { loadCancellationSummary } from '../Cancellations/services/cancellationService';
import { ActivityTargetsPanel } from './components/ActivityTargetsPanel';
import { ReportPicker } from './components/ReportPicker';
import { TeamScopePicker } from './components/TeamScopePicker';
import { ReportButtonGroup } from './components/ReportButtonGroup';
import { PerformanceScoreRow } from './components/PerformanceScoreRow';
import { CollectionDetailsByAgent } from './components/CollectionDetailsByAgent';
import { SupervisoryPerformancePanel } from './components/SupervisoryPerformancePanel';
import { computeSupervisoryPerformanceReport } from './business/supervisoryPerformanceCalculator';

export function Reports() {
  const { user } = useAuth();
  const { currentBranchId } = useBranchContext();
  const navigate = useNavigate();
  const [reportType, setReportType] = useState<ReportType>('trend');
  const [customerRequestFilter, setCustomerRequestFilter] = useState<CustomerRequestFilter>('all');
  const [dateRange, setDateRange] = useState<DateRange>('month');
  const currentYear = new Date().getFullYear();
  // فلتر الشهر: بصيغة yyyy-MM، يُستخدم فقط عندما تكون dateRange = 'month'
  const operationalMonth = useOperationalMonth(user?.id);
  const selectedMonth = format(operationalMonth.selectedMonth, 'yyyy-MM');
  const setSelectedMonth = (value: string) => {
    if (value) operationalMonth.setSelectedMonth(new Date(`${value}-01T12:00:00`));
    else operationalMonth.resetMonth();
  };
  // فلتر الربع السنوي: رقم الربع (1-4) والسنة — يختارهما المستخدم بحرية
  // بدل الاعتماد دائماً على آخر 3 أشهر من تاريخ اليوم
  const [selectedQuarter, setSelectedQuarter] = useState<number>(Math.floor(new Date().getMonth() / 3) + 1);
  const [quarterYear, setQuarterYear] = useState<number>(currentYear);
  // فلتر السنة: يختارها المستخدم بحرية بدل تثبيتها على السنة الحالية دائماً
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [loading, setLoading] = useState(false);
  const reportGuard = useRequestGuard();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [data, setData] = useState<any>(null);
  const [chartData, setChartData] = useState<any[]>([]);
  // فلتر الحالة (مسدد/غير مسدد) لتقرير التحصيل الدوري وإجمالي الإنتاج
  // والتحصيل — بيتحكم بس فى عرض جدول التفاصيل المطبوع (مش فى إجماليات
  // الملخص اللي فوق، اللي بتفضل بتعرض أرقام الفترة كاملة)
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  // فلتر "اختيار مستخدم معين": فاضي = نطاقي أنا كامل (زي الافتراضي القديم).
  // لو اتحدد مستخدم، التقرير بيتحسب على أساس هو وكل اللي تحته فى الهيكل
  // الوظيفي فقط (حسب get_user_subtree)، بدل نطاقي أنا
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [reportAssignments, setReportAssignments] = useState<any[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('all');
  const [selectableUsers, setSelectableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  // الأهداف اليومية المستخدمة لحساب "التقييم الشامل" (درجة النشاط) — تُحمّل
  // مرة واحدة، وتُستخدم فى تبويبات أداء الوكلاء/رؤساء المجموعات/المراقبين
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [activityTargets, setActivityTargets] = useState<(ActivityTargets & { id: string | null }) | null>(null);
  const contextKey = JSON.stringify([user?.id, currentBranchId, reportType, dateRange, selectedMonth, selectedQuarter, quarterYear, selectedYear, selectedUserId, selectedAssignmentId, reportAssignments, customerRequestFilter, activityTargets]);
  const requiresActivity = ['agents', 'group_leaders', 'supervisors', 'supervisory_performance'].includes(reportType);
  // Never show a previous result under newly selected report filters.
  const isInitialLoading = loading && data === null;

  // نمط "latest ref": الـ effect يعيد التحميل عند تغير بيانات الفلاتر فقط (نفس
  // السلوك السابق تمامًا)، ويستدعي دائمًا أحدث نسخة من loadReport عبر ref
  // بدل إدراج الدالة نفسها فى الـ deps (هويتها تتغير كل render فكانت ستسبب
  // إعادة تحميل فى كل render) — بدون أى eslint-disable.
  const loadReportRef = useRef<() => void>(() => {});
  // جذر الصفحة هو نفسه تقرير الطباعة (عليه class="print-report")، فبنمسك بيه
  // عشان زر "حفظ كصورة" يصوّر نفس اللى بيتطبع بالظبط.
  const printReportRef = useRef<HTMLDivElement>(null);
  loadReportRef.current = () => { void loadReport(); };

  useEffect(() => {
    if (user) {
      loadReportRef.current();
    }
    return () => reportGuard.invalidate();
  }, [reportGuard, user, reportType, dateRange, selectedMonth, selectedQuarter, quarterYear, selectedYear, selectedUserId, selectedAssignmentId, reportAssignments, currentBranchId, activityTargets, customerRequestFilter, operationalMonth.ready]);

  useReconnectRefetch(() => { if (user) loadReport(); });

  useEffect(() => {
    let current = true;
    const monthStart = format(startOfMonth(operationalMonth.selectedMonth), 'yyyy-MM-dd');
    setReportAssignments([]);
    if (user) void fetchReportAssignments(user.id, monthStart, currentBranchId).then(rows => { if (current) { setReportAssignments(rows); if (selectedAssignmentId !== 'all' && !rows.some((r: any) => r.assignment_group_id === selectedAssignmentId)) setSelectedAssignmentId('all'); } }).catch(error => console.error('Error loading report assignments:', error));
    setSelectableUsers([]);
    if (user) void (async () => {
      try {
        const baseIds = await fetchUserSubtreeIds(user.id, currentBranchId, monthStart);
        const list = await fetchUsersInSubtree(baseIds);
        if (current) setSelectableUsers(list);
      } catch (error) { console.error('Error loading report users:', error); }
    })();
    return () => { current = false; };
  }, [user, currentBranchId, operationalMonth.selectedMonth]);

  useEffect(() => {
    let current = true;
    void fetchActivityTargets().then(targets => { if (current) setActivityTargets(targets); })
      .catch(error => { if (current) setTargetsError('تعذر تحميل أهداف النشاط؛ أعد المحاولة.'); console.error(error); });
    return () => { current = false; };
  }, []);

  const getDateRange = () => {
    const now = new Date();
    switch (dateRange) {
      case 'month': {
        // استخدام الشهر المُختار من الفلتر بدل الاعتماد دائماً على الشهر الحالي
        const base = selectedMonth ? new Date(`${selectedMonth}-01T00:00:00`) : now;
        return { start: startOfMonth(base), end: endOfMonth(base) };
      }
      case 'quarter': {
        // الربع المختار (1: يناير-مارس ... 4: أكتوبر-ديسمبر) من السنة المختارة
        const startMonth = (selectedQuarter - 1) * 3;
        const start = new Date(quarterYear, startMonth, 1);
        const end = endOfMonth(new Date(quarterYear, startMonth + 2, 1));
        return { start, end };
      }
      case 'year': {
        const yearDate = new Date(selectedYear, 0, 1);
        return { start: startOfYear(yearDate), end: endOfYear(yearDate) };
      }
      default:
        return { start: startOfMonth(now), end: endOfMonth(now) };
    }
  };

  const loadReport = async () => {
    const request = reportGuard.start();
    if (reportType === 'trend' || !user || !operationalMonth.ready) return;
    if (requiresActivity && !activityTargets) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    setData(null);
    setChartData([]);
    let result: { data: typeof data; chartData: typeof chartData } | undefined;
    try {
      const { start, end } = getDateRange();

      // تقرير "نسبة الإلغاءات" لا يحتاج مطلقًا شجرة المستخدمين الفرعية (يعتمد
      // فقط على loadCancellationSummary) — تفادي استعلام RPC غير مستخدم له
      if (reportType === 'cancellations') {
        const cancellationMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');
        const selectedAssignments = selectedAssignmentId === 'all' ? reportAssignments : reportAssignments.filter((a: any) => a.assignment_group_id === selectedAssignmentId);
        const assignmentGroupIds = reportAssignments.length
          ? (await Promise.all(selectedAssignments.map((a: any) => fetchReportAssignmentSubtree(a.assignment_group_id, cancellationMonth)))).flat().filter((id: string, i: number, all: string[]) => all.indexOf(id) === i)
          : undefined;
        result = await loadCancellationsReport(assignmentGroupIds);
      } else {

        const baseUserIds = await fetchUserSubtreeIds(user!.id, currentBranchId, format(startOfMonth(end), 'yyyy-MM-dd'));
        const selectedAssignments = selectedAssignmentId === 'all' ? reportAssignments : reportAssignments.filter((a: any) => a.assignment_group_id === selectedAssignmentId);
        let assignmentGroupIds: string[] | undefined = reportAssignments.length
          ? (await Promise.all(selectedAssignments.map((a: any) => fetchReportAssignmentSubtree(a.assignment_group_id, format(startOfMonth(end), 'yyyy-MM-dd'))))).flat().filter((id: string, i: number, all: string[]) => all.indexOf(id) === i)
          : undefined;
        // لو اختار مستخدمًا بعينه، نضيّق نطاق التعيينات إلى تكليفاته هو وفريقه
        // بدل الاكتفاء بتصفية user_id التي قد تخلط تكليفين للشخص نفسه.
        if (selectedUserId && assignmentGroupIds !== undefined) {
          const selectedUserAssignments = await fetchReportAssignments(selectedUserId, format(startOfMonth(end), 'yyyy-MM-dd'), currentBranchId);
          const selectedUserGroups = (await Promise.all(selectedUserAssignments.map((a: any) => fetchReportAssignmentSubtree(a.assignment_group_id, format(startOfMonth(end), 'yyyy-MM-dd'))))).flat();
          const selectedSet = new Set(selectedUserGroups);
          assignmentGroupIds = assignmentGroupIds.filter((id) => selectedSet.has(id));
        }
        const assignmentUserIds = assignmentGroupIds !== undefined ? await fetchUsersForAssignmentGroups(assignmentGroupIds, format(startOfMonth(end), 'yyyy-MM-dd')) : baseUserIds;
        // نحافظ على فلتر المستخدم داخل نطاق التكليف المختار.
        const userIds = selectedUserId
          ? (await fetchUserSubtreeIds(selectedUserId, currentBranchId, format(startOfMonth(end), 'yyyy-MM-dd'))).filter((id) => baseUserIds.includes(id) && assignmentUserIds.includes(id))
          : assignmentUserIds;

        switch (reportType) {
          case 'customers':
            result = await loadCustomersReport(userIds, start, end, customerRequestFilter, assignmentGroupIds);
            break;
          case 'policies':
            result = await loadPoliciesReport(userIds, assignmentGroupIds);
            break;
          case 'production':
            result = await loadProductionReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'collection':
            result = await loadCollectionReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'production_collection':
            result = await loadProductionAndCollectionReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'overdue':
            result = await loadOverdueReport(userIds, assignmentGroupIds);
            break;
          case 'agents':
            result = await loadAgentsReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'group_leaders':
            result = await loadGroupLeadersReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'supervisors':
            result = await loadSupervisorsReport(userIds, start, end, assignmentGroupIds);
            break;
          case 'supervisory_performance':
            result = await loadSupervisoryPerformanceReport(userIds, start, end, assignmentGroupIds);
            break;
        }
      }
      if (reportGuard.isCurrent(request) && result) {
        setData(result.data); setChartData(result.chartData); setLoadedKey(contextKey);
      }
    } catch (error) {
      if (reportGuard.isCurrent(request)) setLoadError('تعذر تحميل التقرير كاملًا؛ أعد المحاولة.');
      console.error('Error loading report:', error);
    } finally {
      if (reportGuard.isCurrent(request)) setLoading(false);
    }
  };

  const loadCustomersReport = async (
    userIds: string[],
    start: Date,
    end: Date,
    filter: CustomerRequestFilter,
    assignmentGroupIds?: string[],
  ) => {
    const customers = await fetchCustomerRequestsReport(userIds, start, end, filter, assignmentGroupIds);
    const { data: reportData, chartData: chart } = computeCustomersReport(customers);
    return { data: reportData, chartData: chart };
  };

  const loadPoliciesReport = async (userIds: string[], assignmentGroupIds?: string[]) => {
    const policies = await fetchPoliciesForOwners(userIds, assignmentGroupIds);
    const { data: reportData, chartData: chart } = computePoliciesReport(policies);
    return { data: reportData, chartData: chart };
  };

  const loadProductionReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const payments = await fetchPaymentsInRange(start, end, assignmentGroupIds);
    const { data: reportData, chartData: chart } = computeProductionReport(payments, userIds);
    return { data: reportData, chartData: chart };
  };

  const loadCollectionReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const [payments, installmentsDue] = await Promise.all([
      fetchPaymentsInRange(start, end, assignmentGroupIds),
      fetchInstallmentsDueInRange(userIds, start, end, false, assignmentGroupIds),
    ]);
    const { data: reportData, chartData: chart } = computeCollectionReport(payments, installmentsDue, userIds);
    return { data: reportData, chartData: chart };
  };

  const loadProductionAndCollectionReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const [payments, installmentsDue] = await Promise.all([
      fetchPaymentsInRange(start, end, assignmentGroupIds),
      fetchInstallmentsDueInRange(userIds, start, end, true, assignmentGroupIds),
    ]);
    // includeFirstInstallments=true: مستحق ومسدد واحد مجمّع (إنتاج جديد +
    // تحصيل دوري معاً) بدل تقسيمهما لبندين منفصلين
    const { data: reportData, chartData: chart } = computeCollectionReport(payments, installmentsDue, userIds, true);
    return { data: reportData, chartData: chart };
  };

  const loadOverdueReport = async (userIds: string[], assignmentGroupIds?: string[]) => {
    const installments = await fetchAllInstallmentsWithPolicy(assignmentGroupIds);
    const { data: reportData, chartData: chart } = computeOverdueReport(installments, userIds);
    return { data: reportData, chartData: chart };
  };

  const loadAgentsReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    // الثلاثة مستقلون (لا يعتمد أي منهم على نتيجة الآخر) — تنفيذهم بالتوازي
    // بدل التسلسل يقلّل زمن التحميل دون أي تغيير فى النتيجة
    const [agents, payments, dailyStats] = await Promise.all([
      fetchAgentsForReport(userIds, assignmentGroupIds, format(startOfMonth(end), 'yyyy-MM-dd')),
      fetchSimplePaymentsInRange(start, end, assignmentGroupIds),
      fetchDailyStatsForUsers(userIds, start, end),
    ]);
    const dailyStatsByAgent = new Map<string, typeof dailyStats>();
    dailyStats.forEach((row) => {
      if (!dailyStatsByAgent.has(row.agent_id)) dailyStatsByAgent.set(row.agent_id, []);
      dailyStatsByAgent.get(row.agent_id)!.push(row);
    });
    const { data: reportData, chartData: chart } = computeAgentsReport(
      agents, payments, dailyStatsByAgent, activityTargets ?? undefined,
    );
    return { data: reportData, chartData: chart };
  };

  const loadGroupLeadersReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const leaders = await fetchUsersByRole(userIds, ['group_leader'], assignmentGroupIds, format(startOfMonth(end), 'yyyy-MM-dd'));
    const performance = await fetchLeadersPerformance(leaders, start, end, currentBranchId, activityTargets ?? undefined, assignmentGroupIds !== undefined, format(startOfMonth(end), 'yyyy-MM-dd'), assignmentGroupIds);
    const { details } = computeTeamPerformanceReport(performance, 'رئيس المجموعة');

    return { data: { leaders: performance, details }, chartData: performance.map((p) => ({ name: p.name, value: p.finalScore })) };
  };

  // تقرير "نسبة الإلغاءات" له فترة حساب ثابتة دائماً (أول يناير حتى نهاية
  // الشهر الحالي)، مستقلة عن فلاتر الفترة الخاصة بباقي التقارير
  const loadCancellationsReport = async (assignmentGroupIds?: string[]) => {
    if (!user) return;
    const summary = await loadCancellationSummary({ id: user.id, name: user.name, role: user.role }, currentBranchId, assignmentGroupIds);
    const { data: reportData, chartData: chart } = computeCancellationsReport(summary);
    return { data: reportData, chartData: chart };
  };

  const loadSupervisoryPerformanceReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const [users, payments, dailyStats] = await Promise.all([
      fetchSupervisoryPerformanceUsers(userIds, currentBranchId, assignmentGroupIds, format(startOfMonth(end), 'yyyy-MM-dd')),
      fetchSimplePaymentsInRange(start, end, assignmentGroupIds),
      fetchDailyStatsForUsers(userIds, start, end),
    ]);
    const scopedPayments = assignmentGroupIds !== undefined ? payments.map((p: any) => ({ ...p, installment: { ...p.installment, policy: { ...p.installment?.policy, owner_id: p.installment?.policy?.assignment_group_id } } })) : payments;
    const result = computeSupervisoryPerformanceReport(users, scopedPayments, dailyStats, activityTargets ?? undefined);
    return { data: result.data, chartData: result.chartData };
  };

  const loadSupervisorsReport = async (userIds: string[], start: Date, end: Date, assignmentGroupIds?: string[]) => {
    const supervisors = await fetchUsersByRole(userIds, ['supervisor', 'general_supervisor'], assignmentGroupIds, format(startOfMonth(end), 'yyyy-MM-dd'));
    const performance = await fetchLeadersPerformance(supervisors, start, end, currentBranchId, activityTargets ?? undefined, assignmentGroupIds !== undefined, format(startOfMonth(end), 'yyyy-MM-dd'), assignmentGroupIds);
    const { details } = computeTeamPerformanceReport(performance, 'المراقب');

    return { data: { supervisors: performance, details }, chartData: performance.map((p) => ({ name: p.name, value: p.finalScore })) };
  };

  const mainReportButtons: { id: ReportType; label: string; icon: typeof Users }[] = [
    { id: 'trend', label: 'اتجاه الأداء · 6 شهور', icon: TrendingUp },
    { id: 'customers', label: 'طلبات التأمين', icon: Users },
    { id: 'policies', label: 'تقرير الوثائق', icon: FileText },
    { id: 'production', label: 'الإنتاج الجديد', icon: TrendingUp },
    { id: 'collection', label: 'التحصيل الدوري — سنة أولى', icon: Wallet },
    { id: 'production_collection', label: 'إجمالي الإنتاج والتحصيل', icon: Layers },
    { id: 'overdue', label: 'الأقساط المتأخرة', icon: AlertTriangle },
  ];

  const performanceReportButtons: { id: ReportType; label: string; icon: typeof Users }[] = [
    { id: 'agents', label: 'أداء الوكلاء', icon: UserCheck },
    { id: 'group_leaders', label: 'أداء رؤساء المجموعات', icon: Users2 },
    { id: 'supervisors', label: 'أداء المراقبين', icon: ShieldCheck },
    { id: 'supervisory_performance', label: 'أداء المراقبة', icon: Layers },
  ];

  const cancellationsReportButtons: { id: ReportType; label: string; icon: typeof Users }[] = [
    { id: 'cancellations', label: 'نسبة الإلغاءات', icon: XCircle },
  ];

  const reportButtons = [...mainReportButtons, ...performanceReportButtons, ...cancellationsReportButtons];

  // قائمة السنوات المتاحة للاختيار (5 سنوات سابقة + السنة القادمة)
  const scopeMembers = selectableUsers.map(member => ({ id: member.id, name: member.name, roleLabel: ROLE_LABELS[member.role as keyof typeof ROLE_LABELS] || member.role }));

  const yearOptions = Array.from({ length: 7 }, (_, i) => currentYear + 1 - i);

  const { start: periodStart, end: periodEnd } = getDateRange();
  const currentReportLabel = reportType === 'customers'
    ? 'طلبات التأمين وبيانات العملاء'
    : reportType === 'supervisory_performance'
      ? 'أداء المراقبة'
      : reportButtons.find((r) => r.id === reportType)?.label;
  const reportReady = !loading && !loadError && (!requiresActivity || !!activityTargets) && loadedKey === contextKey && !!data;
  const detailsColumns = data?.details && data.details.length > 0 ? Object.keys(data.details[0]) : [];

  // اسم ملف موحّد للطباعة/حفظ PDF وللصورة — بياخد اسم التقرير المختار
  // والفترة، فكل تقرير ينزل باسمه الحقيقى بدل اسم الشركة الثابت.
  const printFileName = `${currentReportLabel ?? 'تقرير'}-${format(periodStart, 'yyyy-MM-dd')}-${format(periodEnd, 'yyyy-MM-dd')}`;

  if (!operationalMonth.ready) return <OperationalMonthNotice period={operationalMonth} />;

  if (reportType === 'trend') return <div className="workspace-page space-y-5">
    <PageHeader title="اتجاه الأداء" subtitle="تطور الإنتاج والتحصيل عبر الشهور ضمن صلاحياتك والفرع المختار" />
    {reportAssignments.length > 1 && <div className="card p-3 print:hidden"><label htmlFor="trend-assignment-filter" className="block text-sm font-semibold text-secondary-700 mb-2">عرض الإدارة</label><select id="trend-assignment-filter" className="input-field" value={selectedAssignmentId} onChange={(e) => setSelectedAssignmentId(e.target.value)}><option value="all">كل الإدارات</option>{reportAssignments.map((a: any) => { const sameLabel = reportAssignments.filter((x: any) => (x.assignment_name && x.assignment_name !== x.role ? x.assignment_name : x.role) === (a.assignment_name && a.assignment_name !== a.role ? a.assignment_name : a.role) && x.branch_id === a.branch_id); const ordinal = sameLabel.findIndex((x: any) => x.assignment_group_id === a.assignment_group_id) + 1; return <option key={a.assignment_group_id} value={a.assignment_group_id}>{a.assignment_name && a.assignment_name !== a.role ? a.assignment_name : ROLE_LABELS[a.role as keyof typeof ROLE_LABELS] || a.role}{sameLabel.length > 1 ? ` — تكليف ${ordinal}` : ''} — {a.branch?.name || 'بدون فرع'}</option>; })}</select></div>}
    <div className="card grid gap-4 sm:grid-cols-2 print:hidden">
      <ReportPicker value={reportType} onSelect={setReportType} groups={[
        { title: 'التقارير', options: mainReportButtons },
        { title: 'تقارير الأداء', options: performanceReportButtons },
        { title: 'الإلغاءات', options: cancellationsReportButtons },
      ]} />
      <TeamScopePicker value={selectedUserId} members={scopeMembers} onSelect={setSelectedUserId} />
    </div>
    {user && <PerformanceTrend userId={user.id} branchId={currentBranchId} selectedUserId={selectedUserId} referenceMonth={operationalMonth.automaticMonth} rootAssignmentIds={reportAssignments.length ? (selectedAssignmentId === 'all' ? reportAssignments.map((a: any) => a.assignment_group_id) : [selectedAssignmentId]) : []} />}
  </div>;

  return (
    <div ref={printReportRef} className="workspace-page workspace-page-reports print-report space-y-6 animate-fadeIn print:space-y-3">
      <LoadNotice message={loadError ?? (requiresActivity ? targetsError : null)} loading={loading} onRetry={() => {
        if (requiresActivity && !activityTargets) {
          setTargetsError(null);
          void fetchActivityTargets().then(setActivityTargets).catch(() => setTargetsError('تعذر تحميل أهداف النشاط؛ أعد المحاولة.'));
        } else void loadReport();
      }} />
      {/* رأس خاص بالطباعة فقط - لا يظهر أثناء الاستخدام العادى */}
      <div className="hidden print:block text-center mb-4">
        <h2 className="text-xl font-bold">{currentReportLabel}</h2>
        <p className="text-sm text-secondary-600 mt-1">
          الفترة من {format(periodStart, 'd MMMM yyyy', { locale: ar })} إلى{' '}
          {format(periodEnd, 'd MMMM yyyy', { locale: ar })}
        </p>
        <p className="text-xs text-secondary-400 mt-1">
          تاريخ الطباعة: {format(new Date(), 'd MMMM yyyy - HH:mm', { locale: ar })}
        </p>
      </div>

      <div className="print:hidden">
        <PageHeader
          title={reportType === 'customers' ? 'طلبات التأمين وبيانات العملاء' : 'مؤشرات الأداء والإحصائيات'}
          subtitle={reportType === 'customers'
            ? 'متابعة طلبات التأمين، حالة الإصدار، وقيمة التأمين حسب الوكيل'
            : 'تقارير أداء الوكلاء ورؤساء المجموعات والمراقبين'}
          action={
            <div className="flex items-center gap-2">
              <button
                disabled={!reportReady}
                onClick={() => { if (reportReady) printWithTitle(printFileName); }}
                className="btn btn-secondary"
                title="طباعة التقرير"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة</span>
              </button>
              {/* نفس التقرير المطبوع بالظبط بس كصورة PNG — والرسومات البيانية
                  مستبعدة منها تلقائيًا (طلب صريح: مش عايز رسومات بيانية فى
                  الحفظ كصورة). لو المحتوى أطول من صفحة بينزل فى أكتر من صورة. */}
              <SaveAsImageButton
                targetRef={printReportRef}
                fileName={printFileName}
                className="btn btn-primary"
                disabled={!reportReady}
              />
            </div>
          }
        />
        {loading && !isInitialLoading && (
          <p className="flex items-center gap-1.5 text-secondary-400 text-xs mt-1.5">
            <RefreshCw className="w-3 h-3 animate-spin" />
            جارِ التحديث...
          </p>
        )}
      </div>

      {reportAssignments.length > 1 && (
        <div className="card p-3 mb-4">
          <label htmlFor="report-assignment-filter" className="block text-sm font-semibold text-secondary-700 mb-2">عرض الإدارة</label>
          <select id="report-assignment-filter" className="input-field" value={selectedAssignmentId} onChange={(e) => setSelectedAssignmentId(e.target.value)}>
            <option value="all">كل الإدارات</option>
            {reportAssignments.map((assignment: any) => { const sameLabel = reportAssignments.filter((a: any) => (a.assignment_name && a.assignment_name !== a.role ? a.assignment_name : a.role) === (assignment.assignment_name && assignment.assignment_name !== assignment.role ? assignment.assignment_name : assignment.role) && a.branch_id === assignment.branch_id); const ordinal = sameLabel.findIndex((a: any) => a.assignment_group_id === assignment.assignment_group_id) + 1; return <option key={assignment.assignment_group_id} value={assignment.assignment_group_id}>{assignment.assignment_name && assignment.assignment_name !== assignment.role ? assignment.assignment_name : ROLE_LABELS[assignment.role as keyof typeof ROLE_LABELS] || assignment.role}{sameLabel.length > 1 ? ` — تكليف ${ordinal}` : ''} — {assignment.branch?.name || 'بدون فرع'}</option>; })}
          </select>
        </div>
      )}
      <div className="card print:hidden border-primary-100/50 bg-gradient-to-br from-white to-primary-50/30 space-y-4">
        <ReportButtonGroup
          title="التقارير"
          buttons={mainReportButtons}
          reportType={reportType}
          onSelect={setReportType}
        />
        <div className="border-t border-primary-100/60 pt-4">
          <ReportButtonGroup
            title="تقارير الأداء"
            buttons={performanceReportButtons}
            reportType={reportType}
            onSelect={setReportType}
          />
        </div>
        <div className="border-t border-primary-100/60 pt-4">
          <ReportButtonGroup
            title="نسبة الإلغاءات"
            buttons={cancellationsReportButtons}
            reportType={reportType}
            onSelect={setReportType}
          />
        </div>
      </div>

      {(reportType === 'agents' || reportType === 'group_leaders' || reportType === 'supervisors' || reportType === 'supervisory_performance') && (
        <ActivityTargetsPanel targets={activityTargets} onSaved={setActivityTargets} />
      )}

      {reportType === 'cancellations' ? (
        <p className="text-sm text-secondary-500 print:hidden">
          فترة الحساب ثابتة دائماً: من أول يناير حتى نهاية الشهر الحالي من سنة {new Date().getFullYear()}
        </p>
      ) : (
        <div className="report-period-filter card print:hidden border-secondary-100 bg-secondary-50/20">
          <div className="flex items-center gap-2 mb-3">
            <span className="report-period-icon flex h-7 w-7 items-center justify-center rounded-lg bg-white shadow-sm text-secondary-600 border border-secondary-100"><Layers className="h-3.5 w-3.5" /></span>
            <label className="text-sm font-bold text-secondary-900">نطاق التقرير والفترة</label>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 items-end gap-3">
            <FilterPicker label="الفترة" value={dateRange} onChange={value => setDateRange(value as DateRange)} options={[{ value: 'month', label: 'شهر محدد' }, { value: 'quarter', label: 'ربع سنوي محدد' }, { value: 'year', label: 'سنة محددة' }]} />

            {dateRange === 'month' && (
              <input
                type="month"
                aria-label="الشهر المحدد للتقرير"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="input-field w-full min-w-0"
              />
            )}

            {dateRange === 'quarter' && (
              <>
                <FilterPicker label="الربع السنوي" value={String(selectedQuarter)} onChange={value => setSelectedQuarter(Number(value))} options={[{ value: '1', label: 'الربع الأول (يناير - مارس)' }, { value: '2', label: 'الربع الثاني (أبريل - يونيو)' }, { value: '3', label: 'الربع الثالث (يوليو - سبتمبر)' }, { value: '4', label: 'الربع الرابع (أكتوبر - ديسمبر)' }]} />
                <FilterPicker label="سنة الربع السنوي" value={String(quarterYear)} onChange={value => setQuarterYear(Number(value))} options={yearOptions.map(year => ({ value: String(year), label: String(year) }))} />
              </>
            )}

            {dateRange === 'year' && (
              <FilterPicker label="السنة" value={String(selectedYear)} onChange={value => setSelectedYear(Number(value))} options={yearOptions.map(year => ({ value: String(year), label: String(year) }))} />
            )}
          </div>
        </div>
      )}

      {reportType === 'customers' && (
        <div className="card print:hidden border-primary-100 bg-gradient-to-br from-white to-primary-50/40 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-secondary-900">حالة طلبات التأمين</p>
              <p className="text-xs text-secondary-500 mt-1">اختر الطلبات التي تريد مراجعتها في التقرير والجدول أدناه</p>
            </div>
            <span className="badge badge-primary">{data?.total ?? 0} نتيجة</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {([
              { value: 'all' as const, label: 'كل الطلبات', icon: Layers },
              { value: 'issuance' as const, label: 'طلبات في الإصدار', icon: RefreshCw },
              { value: 'with_policy' as const, label: 'لها وثائق', icon: FileText },
              { value: 'expired' as const, label: 'طلبات تالفة', icon: XCircle },
            ]).map(({ value, label, icon: Icon }) => {
              const isActive = customerRequestFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setCustomerRequestFilter(value)}
                  className={`min-h-12 rounded-xl border px-3 py-2.5 flex items-center justify-center gap-2 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
                    isActive
                      ? 'bg-primary-600 text-white border-primary-600 shadow-primary-glow-inset'
                      : 'bg-white text-secondary-700 border-secondary-200 hover:border-primary-300 hover:bg-primary-50/50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(reportType === 'production' || reportType === 'collection' || reportType === 'production_collection') && (
        <div className="card print:hidden">
          <div className="flex flex-wrap gap-4">
            <div>
              <label className="input-label">الحالة قبل الطباعة</label>
              <FilterPicker label="الحالة قبل الطباعة" value={statusFilter} onChange={value => setStatusFilter(value as 'all' | 'paid' | 'unpaid')} options={[{ value: 'all', label: 'الكل (مسدد وغير مسدد)' }, { value: 'paid', label: 'مسدد فقط' }, { value: 'unpaid', label: 'غير مسدد فقط' }]} />
            </div>
            <div className="min-w-0 w-full sm:w-72">
              <TeamScopePicker value={selectedUserId} members={scopeMembers} onSelect={setSelectedUserId} />
            </div>
          </div>
        </div>
      )}

      {isInitialLoading || (requiresActivity && !activityTargets && !targetsError) ? (
        <div className="flex items-center justify-center h-48 print:hidden">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
        </div>
      ) : reportReady ? (
        <>
          {reportType === 'customers' && data && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
              {[
                { label: 'إجمالي الطلبات', value: data.total, accentClass: 'bg-primary-50 text-primary-700', icon: Users },
                { label: 'طلبات تالفة', value: data.expiredCount, accentClass: 'bg-secondary-100 text-secondary-700', icon: XCircle },
                { label: 'طلبات في الإصدار', value: data.issuanceCount, accentClass: 'bg-warning-50 text-warning-700', icon: RefreshCw },
                { label: 'طلبات لها وثائق', value: data.withPolicyCount, accentClass: 'bg-success-50 text-success-700', icon: FileText },
                { label: 'إجمالي مبالغ التأمين', value: formatCurrency(data.totalInsuranceAmount || 0), accentClass: 'bg-info-50 text-info-700', icon: Wallet },
              ].map(({ label, value, accentClass, icon: Icon }) => (
                <div key={label} className="relative overflow-hidden rounded-2xl border border-secondary-100 bg-white p-4 shadow-soft transition-transform duration-200 hover:-translate-y-0.5">
                  <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-xl ${accentClass}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-medium text-secondary-500 leading-5">{label}</p>
                  <p className="text-figure mt-1 text-xl font-extrabold text-secondary-900">{value}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:grid-cols-1">
            <div className="lg:col-span-2 card print:shadow-none print:border print:break-inside-avoid">
              <h3 className="type-h3 mb-4 print:hidden">
                {reportType === 'customers' ? 'الطلبات المسجلة حسب الفترة' : currentReportLabel}
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip
                      formatter={(value: any) =>
                        (reportType === 'agents' || reportType === 'group_leaders' || reportType === 'supervisors')
                          ? `${value}%`
                          : formatCurrency(value)
                      }
                      contentStyle={{
                        direction: 'rtl',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0'
                      }}
                    />
                    {reportType === 'collection' || reportType === 'production_collection' ? (
                      <>
                        <Legend />
                        <Bar dataKey="المستحق" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="المسدد" fill="#22c55e" radius={[4, 4, 0, 0]} />
                      </>
                    ) : (
                      <Bar dataKey="value" fill="#22c55e" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card print:shadow-none print:border print:break-inside-avoid">
              <h3 className="type-h3 mb-4">ملخص التقرير</h3>
              {reportReady && data && (
                <div className="space-y-4">
                  {data.supervisoryPerformance && (
                    <div className="space-y-2">
                      <div className="rounded-xl bg-primary-50 p-3">
                        <p className="text-xs font-semibold text-secondary-600">متوسط التقييم النهائي</p>
                        <p className="mt-1 text-2xl font-black text-primary-700">
                          {data.supervisoryPerformance.roots.length > 0
                            ? `${Math.round(data.supervisoryPerformance.roots.reduce((sum: number, root: any) => sum + root.finalScore, 0) / data.supervisoryPerformance.roots.length)}%`
                            : '—'}
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-lg bg-success-50 p-2 text-center"><p className="text-[11px] text-secondary-500">مراقب</p><strong className="text-success-700">{data.supervisoryPerformance.totalSupervisors}</strong></div>
                        <div className="rounded-lg bg-primary-50 p-2 text-center"><p className="text-[11px] text-secondary-500">رئيس مجموعة</p><strong className="text-primary-700">{data.supervisoryPerformance.totalGroupLeaders}</strong></div>
                        <div className="rounded-lg bg-info-50 p-2 text-center"><p className="text-[11px] text-secondary-500">وكيل</p><strong className="text-info-700">{data.supervisoryPerformance.totalAgents}</strong></div>
                      </div>
                    </div>
                  )}

                  {data.cancellationRate !== undefined && (
                    <div className="grid grid-cols-1 gap-3 print:grid-cols-1">
                      <button
                        type="button"
                        onClick={() => navigate('/cancellations')}
                        className="text-right p-4 bg-error-50 rounded-lg hover:bg-error-100 transition-colors print:bg-white print:border print:p-2"
                      >
                        <p className="text-sm text-secondary-600">نسبة الإلغاءات</p>
                        <p className="text-2xl font-bold text-error-700 mt-1">{data.cancellationRate}%</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/cancellations')}
                        className="text-right p-4 bg-error-50 rounded-lg hover:bg-error-100 transition-colors print:bg-white print:border print:p-2"
                      >
                        <p className="text-sm text-secondary-600">المسدد لوثائق الإلغاء المحتسبة (أولى ولاحقة)</p>
                        <p className="text-2xl font-bold text-error-700 mt-1">{formatCurrency(data.cancelledValue)}</p>
                      </button>
                      <div className="p-4 bg-secondary-50 rounded-lg print:bg-white print:border print:p-2">
                        <p className="text-sm text-secondary-600">التحصيل المحتسب هذا العام (أولى ولاحقة)</p>
                        <p className="text-lg font-semibold text-secondary-800 mt-1">{formatCurrency(data.totalCollected)}</p>
                        <p className="text-sm text-secondary-500 mt-1">{data.count} وثيقة داخلة في الحساب</p>
                      </div>
                    </div>
                  )}

                  {data.dueTotal !== undefined && (
                    <div className="grid grid-cols-1 gap-3 print:grid-cols-1">
                      <div className="p-4 bg-amber-50 rounded-lg print:bg-white print:border print:p-2">
                        <p className="text-sm text-secondary-600">أقساط السنة الأولى المستحقة خلال الفترة</p>
                        <p className="text-2xl font-bold text-amber-700 mt-1">{formatCurrency(data.dueTotal)}</p>
                      </div>
                      <div className="p-4 bg-success-50 rounded-lg print:bg-white print:border print:p-2">
                        <p className="text-sm text-secondary-600">تحصيل السنة الأولى لشهور الفترة</p>
                        <p className="text-2xl font-bold text-success-700 mt-1">{formatCurrency(data.paidTotal)}</p>
                        {data.count !== undefined && (
                          <p className="text-sm text-secondary-500 mt-1">{data.count} دفعة مسجّلة</p>
                        )}
                      </div>
                      <div className="p-4 bg-primary-50 rounded-lg print:bg-white print:border print:p-2">
                        <p className="text-sm text-secondary-600">المحصل ÷ المستحق خلال الفترة</p>
                        <p className="text-2xl font-bold text-primary-700 mt-1">
                          {data.collectionRatePeriod !== null ? `${data.collectionRatePeriod}%` : '—'}
                        </p>
                      </div>
                    </div>
                  )}

                  {data.dueTotal !== undefined && <p className="text-xs text-secondary-500">المستحق حسب تاريخ استحقاق القسط، والمحصل حسب شهر التحصيل المسجل، وليس تاريخ إدخال العملية. قد يشمل المحصل أقساطًا مستحقة خارج الفترة؛ لذلك قد تتجاوز النسبة 100٪. لا يشمل تحصيل السنوات اللاحقة.</p>}

                  {data.total !== undefined && (
                    <div className="p-4 bg-primary-50 rounded-lg print:bg-white print:border print:p-2">
                      <p className="text-sm text-secondary-600">الإجمالي</p>
                      <p className="text-2xl font-bold text-primary-700 mt-1">
                        {(typeof data.total === 'number' && reportType.includes('production')) ||
                        reportType.includes('collection') ||
                        reportType === 'overdue'
                          ? formatCurrency(data.total)
                          : data.total}
                      </p>
                      {data.count !== undefined && (
                        <p className="text-sm text-secondary-500 mt-1">
                          {data.count} سجل
                        </p>
                      )}
                    </div>
                  )}

                  {data.byStatus && (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-secondary-600">نشط</span>
                        <span className="font-semibold text-success-700">{data.byStatus.active}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-secondary-600">ملغى</span>
                        <span className="font-semibold text-error-700">{data.byStatus.cancelled}</span>
                      </div>
                    </div>
                  )}

                  {data.agents && (
                    <div className="space-y-2 max-h-64 overflow-y-auto print:max-h-none print:overflow-visible">
                      {data.agents.map((agent: any, idx: number) => (
                        <PerformanceScoreRow key={agent.id || idx} name={agent.name} entry={agent} />
                      ))}
                    </div>
                  )}

                  {data.leaders && (
                    <div className="space-y-2 max-h-64 overflow-y-auto print:max-h-none print:overflow-visible">
                      {data.leaders.map((leader: any, idx: number) => (
                        <PerformanceScoreRow
                          key={leader.id || idx}
                          name={leader.name}
                          subLabel={`${leader.count} عضو`}
                          entry={leader}
                        />
                      ))}
                    </div>
                  )}

                  {data.supervisors && (
                    <div className="space-y-2 max-h-64 overflow-y-auto print:max-h-none print:overflow-visible">
                      {data.supervisors.map((supervisor: any, idx: number) => (
                        <PerformanceScoreRow
                          key={supervisor.id || idx}
                          name={supervisor.name}
                          subLabel={`${supervisor.count} عضو`}
                          entry={supervisor}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {reportType === 'supervisory_performance' && data?.supervisoryPerformance && (
            <SupervisoryPerformancePanel report={data.supervisoryPerformance} />
          )}

          {(reportType === 'collection' || reportType === 'production_collection') ? (
            <CollectionDetailsByAgent
              installments={data?.installmentsRaw || []}
              statusFilter={statusFilter}
            />
          ) : reportType === 'customers' ? (
            <div className="card print:shadow-none print:border print:break-inside-avoid space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="type-h3">سجل طلبات التأمين</h3>
                  <p className="text-xs text-secondary-500 mt-1">الاسم، تاريخ التسجيل، مبلغ التأمين، والوكيل المسؤول</p>
                </div>
                <span className="badge badge-secondary">{data?.total ?? 0} طلب</span>
              </div>
              {data?.details?.length > 0 ? (
                <div className="table-container table-zebra print:hover:bg-transparent">
                  <table className="min-w-[760px]">
                    <thead>
                      <tr>
                        <th scope="col">اسم العميل</th>
                        <th scope="col">تاريخ التسجيل</th>
                        <th scope="col">مبلغ التأمين</th>
                        <th scope="col">اسم الوكيل</th>
                        <th scope="col">الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.details.map((row: Record<string, any>, idx: number) => (
                        <tr key={`${row['اسم العميل']}-${idx}`}>
                          <td className="font-semibold text-secondary-900">{row['اسم العميل']}</td>
                          <td className="text-secondary-600">{row['تاريخ التسجيل']}</td>
                          <td className="font-bold text-primary-700">{row['مبلغ التأمين']}</td>
                          <td className="text-secondary-700">{row['اسم الوكيل']}</td>
                          <td>
                            <span className={row['الحالة'] === 'في الإصدار' ? 'badge badge-warning' : row['الحالة'] === 'طلب تالف' ? 'badge badge-secondary' : 'badge badge-success'}>
                              {row['الحالة']}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state py-8">
                  <div className="empty-state-icon"><FileText className="w-5 h-5" /></div>
                  <p className="empty-state-title">لا توجد طلبات مطابقة</p>
                  <p className="empty-state-desc">جرّب تغيير حالة الطلب أو الفترة المحددة</p>
                </div>
              )}
            </div>
          ) : (
            <div className="card print:shadow-none print:border print:break-inside-avoid">
              <h3 className="type-h3 mb-4">تفاصيل السجلات</h3>
              {detailsColumns.length > 0 ? (
                <div className="table-container print:hover:bg-transparent">
                  <table>
                    <thead>
                      <tr>
                        {detailsColumns.map((col) => (
                          <th scope="col" key={col}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.details.map((row: Record<string, any>, idx: number) => (
                        <tr key={idx}>
                          {detailsColumns.map((col) => (
                            <td key={col}>{row[col]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-secondary-400 text-center py-6">لا توجد سجلات في هذه الفترة</p>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
