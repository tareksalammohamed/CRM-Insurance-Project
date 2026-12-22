import { OperationalMonthNotice } from '../../features/closingExtensions/OperationalMonthNotice';
import { LoadNotice } from '../../components/feedback/LoadNotice';
import { useDashboard } from './hooks/useDashboard';
import { DashboardLoading } from './components/DashboardLoading';
import { DashboardHeader } from './components/DashboardHeader';
import { DashboardEmptyState } from './components/DashboardEmptyState';
import { DashboardStats } from './components/DashboardStats';
import { DashboardTargets } from './components/DashboardTargets';
import { DashboardPerformance } from './components/DashboardPerformance';
import { DashboardKPIs } from './components/DashboardKPIs';
import { DashboardCharts } from './components/DashboardCharts';
import { useAuth } from '../../hooks/useAuth';
import { AdminDashboard } from '../AdminDashboard';
import { ROLE_LABELS } from '../../lib/supabase';
import { useState } from 'react';
import { Building2, Check, ChevronDown, Layers3 } from 'lucide-react';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';

function OperationalDashboard() {
  const [assignmentPickerOpen, setAssignmentPickerOpen] = useState(false);
  const {
    stats,
    assignments,
    selectedAssignmentId,
    setSelectedAssignmentId,
    loading,
    teamLoading,
    teamError,
    dashboardError,
    dashboardNotice,
    lastUpdated,
    refreshing,
    refresh,
    operationalMonth,
    selectedMonth,
    isCurrentMonth,
    goToPreviousMonth,
    goToNextMonth,
    goToCurrentMonth,
    cancellationSummary,
    cancellationLoading,
    policyStatusData,
    teamPerformanceSections,
    sheetStack,
    user,
    getChildrenDetails,
    openTeamMemberSheet,
    handleSelectChild,
    handleSheetBack,
    handleSheetClose,
  } = useDashboard();

  if (!operationalMonth.ready) return <OperationalMonthNotice period={operationalMonth} />;

  if (loading) {
    return <DashboardLoading />;
  }

  if (dashboardError) return <div className="dashboard-page"><LoadNotice message={dashboardError} loading={refreshing} onRetry={() => void refresh()} /></div>;

  return (
    <div className="dashboard-page space-y-6 animate-fadeIn">
      <LoadNotice message={dashboardNotice} loading={refreshing} onRetry={() => void refresh()} />
      {assignments.length > 1 && (
        <>
          <div className="card p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-secondary-700">
              <Layers3 className="h-4 w-4 text-primary-600" />
              <label htmlFor="dashboard-assignment-filter">عرض الإدارة</label>
            </div>
            <button
              id="dashboard-assignment-filter"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={assignmentPickerOpen}
              onClick={() => setAssignmentPickerOpen(true)}
              className="input-field flex min-h-14 w-full items-center gap-3 rounded-2xl border border-primary-200 bg-gradient-to-l from-primary-50/70 to-white px-4 text-start shadow-sm transition hover:border-primary-300 active:scale-[0.995]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
                <Building2 className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1 truncate font-bold text-secondary-900">
                {selectedAssignmentId === 'all' ? 'كل الإدارات' : (() => {
                  const selected = assignments.find((a: any) => a.assignment_group_id === selectedAssignmentId);
                  if (!selected) return 'اختر الإدارة';
                  const name = selected.assignment_name && selected.assignment_name !== selected.role ? selected.assignment_name : ROLE_LABELS[selected.role as keyof typeof ROLE_LABELS] || selected.role;
                  return `${name} — ${selected.branch?.name || 'بدون فرع'}`;
                })()}
              </span>
              <ChevronDown className="h-5 w-5 shrink-0 text-secondary-500" />
            </button>
          </div>
          {assignmentPickerOpen && (
            <AppBottomSheet title="اختيار نطاق الإدارة" subtitle={<p className="mt-1 text-xs text-secondary-500">حدد الإدارة التي تريد عرض بياناتها</p>} onClose={() => setAssignmentPickerOpen(false)}>
              <div className="space-y-1 px-3 pb-3">
                <button type="button" onClick={() => { setSelectedAssignmentId('all'); setAssignmentPickerOpen(false); }}
                  aria-pressed={selectedAssignmentId === 'all'}
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition"
                  style={selectedAssignmentId === 'all' ? { background: 'var(--brand-soft)', color: 'var(--brand-ink)' } : undefined}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-100 text-secondary-600"><Layers3 className="h-4 w-4" /></span>
                  <span className="flex-1 font-bold">كل الإدارات</span>
                  {selectedAssignmentId === 'all' && <Check className="h-5 w-5 shrink-0" />}
                </button>
                {assignments.map((assignment: any) => {
                  const sameLabel = assignments.filter((a: any) => (a.assignment_name && a.assignment_name !== a.role ? a.assignment_name : a.role) === (assignment.assignment_name && assignment.assignment_name !== assignment.role ? assignment.assignment_name : assignment.role) && a.branch_id === assignment.branch_id);
                  const ordinal = sameLabel.findIndex((a: any) => a.assignment_group_id === assignment.assignment_group_id) + 1;
                  const name = assignment.assignment_name && assignment.assignment_name !== assignment.role ? assignment.assignment_name : ROLE_LABELS[assignment.role as keyof typeof ROLE_LABELS] || assignment.role;
                  const label = `${name}${sameLabel.length > 1 ? ` — تكليف ${ordinal}` : ''}`;
                  return <button key={assignment.assignment_group_id} type="button"
                    onClick={() => { setSelectedAssignmentId(assignment.assignment_group_id); setAssignmentPickerOpen(false); }}
                    aria-pressed={selectedAssignmentId === assignment.assignment_group_id}
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition hover:bg-secondary-50"
                    style={selectedAssignmentId === assignment.assignment_group_id ? { background: 'var(--brand-soft)', color: 'var(--brand-ink)' } : undefined}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700"><Building2 className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1"><span className="block font-bold">{label}</span><span className="mt-0.5 block text-xs opacity-70">{assignment.branch?.name || 'بدون فرع'}</span></span>
                    {selectedAssignmentId === assignment.assignment_group_id && <Check className="h-5 w-5 shrink-0" />}
                  </button>;
                })}
              </div>
            </AppBottomSheet>
          )}
        </>
      )}
      <DashboardHeader
        selectedMonth={selectedMonth}
        isCurrentMonth={isCurrentMonth}
        onPreviousMonth={goToPreviousMonth}
        onNextMonth={goToNextMonth}
        onCurrentMonth={goToCurrentMonth}
        lastUpdated={lastUpdated}
        refreshing={refreshing}
        onRefresh={refresh}
        userName={user?.name}
      />

      {stats && stats.totalPolicies === 0 && stats.totalCustomers === 0 && (
        <DashboardEmptyState />
      )}

      <section className="dashboard-section-block" aria-labelledby="dashboard-overview-title">
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-section-kicker">ملخص المحفظة</span>
            <h3 id="dashboard-overview-title">العملاء والوثائق والإنتاج</h3>
          </div>
          <span className="dashboard-section-note">أرقام الشهر المختار</span>
        </div>
        <DashboardStats stats={stats} selectedMonth={selectedMonth} />
      </section>

      <section className="dashboard-section-block" aria-label="أهداف الشهر">
        <DashboardTargets stats={stats} selectedMonth={selectedMonth} />
      </section>

      <section className="dashboard-section-block" aria-label="إحصائيات الفريق">
        {teamLoading ? <p role="status" className="text-sm text-secondary-500 py-4">جاري تحميل تفاصيل أداء الفريق...</p> : teamError ? <p role="status" className="text-sm text-error-600 py-4">{teamError}</p> : <DashboardPerformance
          teamPerformanceSections={teamPerformanceSections}
          sheetStack={sheetStack}
          getChildrenDetails={getChildrenDetails}
          openTeamMemberSheet={openTeamMemberSheet}
          handleSelectChild={handleSelectChild}
          handleSheetBack={handleSheetBack}
          handleSheetClose={handleSheetClose}
          selectedMonth={selectedMonth}
        />}
      </section>

      <section className="dashboard-section-block" aria-labelledby="dashboard-collection-title">
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-section-kicker">السيولة والمتابعة</span>
            <h3 id="dashboard-collection-title">التحصيل والإلغاءات</h3>
          </div>
          <span className="dashboard-section-note">اختصارات للمراجعة</span>
        </div>
        <DashboardKPIs stats={stats} cancellationSummary={cancellationSummary} cancellationLoading={cancellationLoading} selectedMonth={selectedMonth} />
      </section>

      <section className="dashboard-section-block dashboard-charts-block" aria-label="الرسوم البيانية">
        <DashboardCharts
          stats={stats}
          selectedMonth={selectedMonth}
          policyStatusData={policyStatusData}
        />
      </section>
    </div>
  );
}


export function Dashboard() {
  const { user } = useAuth();

  if (user?.role === 'super_admin') {
    return <AdminDashboard />;
  }

  return <OperationalDashboard />;
}
