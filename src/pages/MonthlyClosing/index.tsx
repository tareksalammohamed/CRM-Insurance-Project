import { useOperationalMonth } from '../../features/closingExtensions/useOperationalMonth';
import { OperationalMonthNotice } from '../../features/closingExtensions/OperationalMonthNotice';
import { ClosingExtensionControl } from '../../features/closingExtensions/ClosingExtensionControl';
import { useRequestGuard } from '../../hooks/useRequestGuard';
import { LoadNotice } from '../../components/feedback/LoadNotice';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useReconnectRefetch } from '../../hooks/useReconnectRefetch';
import { useBranchContext } from '../../lib/branchContext';
import { ROLE_LABELS, canCloseMonth, canViewMonthlyClosing } from '../../lib/supabase';
import {
  Lock, Unlock, CheckCircle, AlertCircle,
  ChevronLeft, ChevronRight, TrendingUp,
  Users, FileText, ChevronDown, ChevronUp,
  Printer
} from 'lucide-react';
import clsx from 'clsx';
import { format, startOfMonth, subMonths, addMonths } from 'date-fns';
import { ar } from 'date-fns/locale';

import type { AgentSummary, SupervisorSummary, SupervisorAgg, PrintDetailRow } from './types';
import { fmt } from './utils';
import { AgentRow } from './components/AgentRow';
import { PrintReport, type NewFormationUser } from './components/PrintReport';
import { PrintSetupModal } from './components/PrintSetupModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import {
  fetchClosingRecord, fetchUserSubtreeIds, fetchUsersByIds, fetchBranchRoleMap,
  fetchMonthPayments, filterPaymentsByOwnerIds, fetchFirstWorkMonthByOwnerIds, closeMonth, openMonth,
  fetchBranchesForUserIds, fetchGeneralSupervisorAssignments,
} from './services/monthlyClosingService';
import type { Branch } from '../../features/branches/types';
import { buildMonthlyClosingSummary } from './business/monthlyClosingCalculator';
import { printWithTitle } from '../../lib/printWithTitle';
import { saveElementAsImages } from '../../lib/saveAsImage';
import { useNotify } from '../../lib/notify';

// ─── component ────────────────────────────────────────────
export function MonthlyClosing() {
  const { user } = useAuth();
  const notify = useNotify();
  const { currentBranchId, branches: branchMemberships } = useBranchContext();
  const printRef = useRef<HTMLDivElement>(null);
  // عنصر التقرير المطبوع نفسه — بيتصوّر كما هو عند "حفظ كصورة"
  const printReportRef = useRef<HTMLDivElement>(null);

  const operationalMonth = useOperationalMonth(user?.id);
  const { selectedMonth, setSelectedMonth } = operationalMonth;
  const [loading, setLoading]             = useState(true);
  // بيبقى true بعد أول تحميل ناجح — بيفرّق بين "أول فتح للصفحة" (يستحق
  // شاشة تحميل كاملة) و"تغيير الشهر" بعد كده (يحافظ على آخر تقرير ظاهر
  // مع مؤشر تحديث بسيط بدل ما تختفي الشاشة بالكامل فى كل مرة)
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const contextKey = `${user?.id}:${currentBranchId}:${format(selectedMonth, 'yyyy-MM-dd')}`;
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const requestGuard = useRequestGuard();
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const ready = !loading && !loadError && loadedKey === contextKey;
  const isInitialLoading = (loading && !hasLoadedOnce) || loadedKey !== contextKey;
  const [processing, setProcessing]       = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'close' | 'open'>('close');

  // بيانات بيدخلها المستخدم قبل الطباعة مباشرة (اسم الفرع وتاريخ التقفيل
  // اللي هيتكتب فعليًا في التقرير المطبوع) — اسم الفرع بقى مُختار من قائمة
  // فروع حقيقية (جدول branches) بدل حقل نصي حر، لكن القيمة المخزّنة والمستخدمة
  // فى PrintReport.tsx نصية زي ما هي بالظبط من غير أي تعديل هناك.
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [savingImage, setSavingImage]     = useState(false);
  const [branchName, setBranchName]       = useState('');
  const [printBranches, setPrintBranches] = useState<Branch[]>([]);
  const [printClosingDate, setPrintClosingDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [selectedGeneralSupervisorId, setSelectedGeneralSupervisorId] = useState('');

  // report data
  const [isClosed, setIsClosed]           = useState(false);
  const [closingRecord, setClosingRecord] = useState<any>(null);
  const [grandProduction, setGrandProduction] = useState(0);
  const [grandCollection, setGrandCollection] = useState(0);
  const [supervisors, setSupervisors]     = useState<SupervisorSummary[]>([]);
  const [directAgents, setDirectAgents]   = useState<AgentSummary[]>([]);
  const [printSupervisors, setPrintSupervisors] = useState<SupervisorAgg[]>([]);
  const [printDetailRows, setPrintDetailRows]   = useState<PrintDetailRow[]>([]);
  const [printFormationUsers, setPrintFormationUsers] = useState<NewFormationUser[]>([]);
  const [screenSupervisorScopes, setScreenSupervisorScopes] = useState<Map<string, { id: string; name: string }>>(new Map());
  const [printGeneralSupervisors, setPrintGeneralSupervisors] = useState<{ id: string; name: string }[]>([]);

  const [assignmentTotals, setAssignmentTotals] = useState<Map<string, { production: number; collection: number }>>(new Map());

  // UI expand state
  const [expandedSupervisors, setExpandedSupervisors] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups]           = useState<Set<string>>(new Set());
  const [expandedAgents, setExpandedAgents]           = useState<Set<string>>(new Set());

  // عرض الصفحة نفسها: أي مدير من Group Leader فما فوق (نطاقه الإداري فقط)
  const canView = user && canViewMonthlyClosing(user.role);
  // تنفيذ تقفيل/فتح الشهر (عملية تخص النظام كله): Supervisor فما فوق فقط
  const canClose = user && canCloseMonth(user.role);

  // ملحوظة: تعريف loadData بقى تحت (useCallback) والـeffect اللي بيستدعيه
  // اتنقل بعده مباشرةً — نفس مرة/توقيت التحميل بالظبط، بدون تحذير.

  // ── load ──────────────────────────────────────────────
  // منطق التحميل والحسابات المالية جوّاه ما اتغيّر ولا حرف — اللي اتغير هو
  // إنه بقى useCallback بنفس الـdeps اللي كانت معلنة يدويًا على الـeffect
  // (user / selectedMonth / currentBranchId).
  const loadData = useCallback(async () => {
    if (!operationalMonth.ready) return;
    const request = requestGuard.start();
    const current = () => requestGuard.isCurrent(request) && contextRef.current === contextKey;
    setLoading(true);
    setLoadError(null);
    try {
      const monthStr = format(selectedMonth, 'yyyy-MM-dd');

      // 1. حالة التقفيل
      const closingData = await fetchClosingRecord(monthStr);


      // 2. كل المستخدمين تحت المستخدم الحالي — فى سياق الفرع الحالي
      // (currentBranchId من BranchProvider العام)، عبر user_branch_roles
      // بدل الاعتماد المباشر على users.manager_id.
      const ids = await fetchUserSubtreeIds(user!.id, currentBranchId, monthStr);
      const usersData = await fetchUsersByIds(ids);
      const branchRoles = await fetchBranchRoleMap(currentBranchId, ids, monthStr);

      // فروع مودال الطباعة: مقصورة على الفروع التابعة للنطاق الحالي (ids)
      // بس، مش كل فروع التطبيق.
      const branches = await fetchBranchesForUserIds(ids);

      // 3. كل المدفوعات الفعلية للشهر (غير ملغاة)
      const paymentsRaw = await fetchMonthPayments(monthStr);
      const payments = filterPaymentsByOwnerIds(paymentsRaw, ids);

      // مستخدم جديد للتشكيل = أول حركة شغل فعلية له في شهر التقفيل،
      // حتى لو كان الحساب أُنشئ قبل ذلك. نُبقي التشكيل مستقلًا عن التقفيل
      // في التاريخ، وسيظهر عليه يوم 1 من الشهر.
      const paymentOwnerIds = Array.from(new Set(
        payments.map((p) => p.installment?.policy?.owner_id).filter(Boolean),
      ));
      const firstWorkMonthByOwner = await fetchFirstWorkMonthByOwnerIds(paymentOwnerIds);
      const usersById = new Map(usersData.map((u) => [u.id, u]));
      const formationUsers = usersData
        .filter((u) => firstWorkMonthByOwner.get(u.id) === monthStr)
        .map((u) => {
          const managerId = branchRoles.get(u.id)?.manager_id ?? u.manager_id;
          const role = branchRoles.get(u.id)?.role ?? u.role;
          let generalSupervisorId = role === 'general_supervisor' ? u.id : null;
          let ancestorId = managerId;
          let ancestorHops = 0;
          while (!generalSupervisorId && ancestorId && ancestorHops < 8) {
            const ancestor = usersById.get(ancestorId);
            if (!ancestor) break;
            const ancestorRole = branchRoles.get(ancestorId)?.role ?? ancestor.role;
            if (ancestorRole === 'general_supervisor') generalSupervisorId = ancestor.id;
            ancestorId = branchRoles.get(ancestorId)?.manager_id ?? ancestor.manager_id;
            ancestorHops += 1;
          }
          return { id: u.id, name: u.name, role, managerName: managerId ? usersById.get(managerId)?.name : undefined, generalSupervisorId: generalSupervisorId ?? undefined };
        });

      // أصحاب شغل فعلي (إنتاج أو تحصيل) مسجل الشهر ده — بيتحسبوا فى إقفال
      // الشهر حتى لو الوكيل بقى غير نشط أو محذوف دلوقتي، لأن شغل السنة
      // بيتحسب على صاحبه الأصلي مهما حصل له بعدين.
      const ownerIdsWithMovementThisMonth = new Set(
        payments.map((p) => p.installment.policy.owner_id),
      );

      // الشاشة التشغيلية تستبعد الوكيل المحذوف أو غير النشط لو مفيش شغل
      // باسمه الشهر ده (عشان مايتكدسش وكلاء قدامى فاضيين على الشاشة)، لكن
      // لو له مدفوعات فعلية الشهر ده بيفضل ظاهر ومحسوب زي أي وكيل نشط —
      // ولا نغيّر usersData الأصلية لأنها المصدر المقصود للإقفال المطبوع
      // التاريخي أصلًا.
      const screenUsersData = usersData
        .map((u) => {
          const branchRole = branchRoles.get(u.id);
          return branchRole ? { ...u, role: branchRole.role, manager_id: branchRole.manager_id } : u;
        })
        .filter((u) => {
          const isAgent = u.role === 'agent' || u.role === 'premium_agent';
          if (!isAgent) return true;
          const isActive = u.is_active !== false && !u.deleted_at;
          return isActive || ownerIdsWithMovementThisMonth.has(u.id);
        });

      // 4-5. ملخص الشاشة وبيانات التقرير المطبوع يُبنيان منفصلين عمدًا.
      const screenSummary = buildMonthlyClosingSummary(
        { id: user!.id, name: user!.name, role: user!.role },
        screenUsersData,
        payments,
        currentBranchId,
        branchRoles,
      );
      // تقرير المراقب يحتاج اسم المراقب العام الموقّع، رغم أن نطاق الحساب
      // يبدأ من المراقب ولا يحتوي على والديه. نضيف سلسلة المديرين للتقرير
      // المطبوع فقط؛ لا نغيّر نطاق المدفوعات أو أي إجمالي في التقفيل.
      const printUsersData = [...usersData];
      const knownPrintUsers = new Map(printUsersData.map((u) => [u.id, u]));
      let nextManagerId = branchRoles.get(user!.id)?.manager_id
        ?? usersData.find((u) => u.id === user!.id)?.manager_id
        ?? null;
      let managerHops = 0;
      while (nextManagerId && managerHops < 8 && !knownPrintUsers.has(nextManagerId)) {
        const managers = await fetchUsersByIds([nextManagerId]);
        const manager = managers[0];
        if (!manager) break;
        printUsersData.push(manager);
        knownPrintUsers.set(manager.id, manager);
        nextManagerId = manager.manager_id;
        managerHops += 1;
      }

      // اسم الموقّع يُحدد من سلسلة المديرين المضافة للتقرير، وليس من دور
      // المستخدم الذي ضغط زر الطباعة. هذا يضمن ظهور اسم سمر وتوقيعها عند
      // طباعة المراقب نفسه.
      let signer: (typeof printUsersData)[number] | undefined;
      let signerId = branchRoles.get(user!.id)?.manager_id
        ?? usersData.find((u) => u.id === user!.id)?.manager_id
        ?? null;
      let signerHops = 0;
      while (signerId && signerHops < 8) {
        const candidate = knownPrintUsers.get(signerId);
        if (!candidate) break;
        if ((branchRoles.get(candidate.id)?.role ?? candidate.role) === 'general_supervisor') {
          signer = candidate;
          break;
        }
        signerId = branchRoles.has(candidate.id) ? branchRoles.get(candidate.id)!.manager_id : candidate.manager_id;
        signerHops += 1;
      }

      const printSummary = buildMonthlyClosingSummary(
        { id: user!.id, name: user!.name, role: user!.role },
        printUsersData,
        payments,
        currentBranchId,
        branchRoles,
      );

      if (!current()) return;
      setIsClosed(!!closingData && !closingData.is_open);
      setClosingRecord(closingData);
      setPrintBranches(branches);
      setLoadedKey(contextKey);
      setGrandProduction(screenSummary.grandProduction);
      setGrandCollection(screenSummary.grandCollection);
      // Screen rows are assigned after resolving general-supervisor scopes below.
      setDirectAgents(screenSummary.directAgents);
      const printSupervisorsWithSigner = printSummary.printSupervisors.map((sv) => ({
        ...sv,
        generalSupervisorId: sv.generalSupervisorId ?? signer?.id,
        generalSupervisorName: sv.generalSupervisorName ?? signer?.name,
      }));
      // الاختيار مبني على المراقبات العامة في نطاق الفرع، حتى لو لم تكن لها حركة هذا الشهر.
      // One person may own multiple independent assignments in the same branch.
      // Keep the assignment ID (not the user ID) as the report scope.
      const assignmentOwners = user!.role === 'general_supervisor' ? [user!.id]
        : user!.role === 'development_manager' ? usersData.filter(u => (branchRoles.get(u.id)?.role ?? u.role) === 'general_supervisor').map(u => u.id) : [];
      const assignments = currentBranchId ? (await Promise.all(assignmentOwners.map(async ownerId =>
        (await fetchGeneralSupervisorAssignments(ownerId, currentBranchId, monthStr)).map(a => ({ ...a, ownerId }))
      ))).flat() : [];
      setAssignmentTotals(new Map());
      if (assignments.length > 1 || (user!.role === 'development_manager' && assignments.length > 0)) {
        const totals = new Map<string, { production: number; collection: number }>();
        const screenRows: SupervisorSummary[] = [];
        const scopes = new Map<string, { id: string; name: string }>();
        const printRows: SupervisorAgg[] = [];
        const detailRows: PrintDetailRow[] = [];
        const options: { id: string; name: string }[] = [];
        const ownerScopes = new Map<string, { id: string; name: string }>();
        // A person can belong to more than one administration. Attribute each
        // payment by its policy's immutable assignment, not by owner ID alone.
        const assignmentByGroup = new Map<string, string>();
        const assignmentsByOwner = new Map<string, string[]>();
        for (const a of assignments) {
          assignmentByGroup.set(a.id, a.id);
          for (const row of a.rows) {
            assignmentByGroup.set(row.assignment_group_id, a.id);
            const list = assignmentsByOwner.get(row.user_id) ?? [];
            if (!list.includes(a.id)) list.push(a.id);
            assignmentsByOwner.set(row.user_id, list);
          }
        }
        const paymentScope = (p: typeof payments[number]): string | undefined => {
          const policy = p.installment.policy as typeof p.installment.policy & { assignment_group_id?: string | null };
          if (policy.assignment_group_id) return assignmentByGroup.get(policy.assignment_group_id);
          const candidates = assignmentsByOwner.get(policy.owner_id) ?? [];
          // Legacy rows without a snapshot must never be counted twice.
          return candidates.length === 1 ? candidates[0] : undefined;
        };
        for (const assignment of assignments) {
          const owner = usersById.get(assignment.ownerId) ?? user!;
          const baseName = assignment.name && assignment.name !== 'general_supervisor'
            ? assignment.name : owner.name + ' — المراقبة العامة';
          const sameNames = assignments.filter(a => (a.name && a.name !== 'general_supervisor' ? a.name : (usersById.get(a.ownerId)?.name ?? '') + ' — المراقبة العامة') === baseName);
          const name = sameNames.length > 1 ? `${baseName} (${sameNames.findIndex(a => a.id === assignment.id) + 1})` : baseName;
          const scope = { id: assignment.id, name };
          options.push(scope);
          const roleMap = new Map(assignment.rows.map(r => [r.user_id, { role: r.role, manager_id: r.manager_id }]));
          const memberIds = new Set(roleMap.keys());
          const scopedUsers = printUsersData.filter(u => memberIds.has(u.id));
          const scopedScreenUsers = screenUsersData.filter(u => memberIds.has(u.id));
          const scopedPayments = payments.filter(p => memberIds.has(p.installment.policy.owner_id) && paymentScope(p) === assignment.id);
          for (const id of memberIds) if (id !== owner.id) ownerScopes.set(id, scope);
          const ref = { id: owner.id, name: owner.name, role: 'general_supervisor' as const };
          const screen = buildMonthlyClosingSummary(ref, scopedScreenUsers, scopedPayments, currentBranchId, roleMap);
          const report = buildMonthlyClosingSummary(ref, scopedUsers, scopedPayments, currentBranchId, roleMap);
          totals.set(scope.id, { production: screen.grandProduction, collection: screen.grandCollection });
          for (const row of screen.supervisors) { screenRows.push(row); scopes.set(row.supervisorId, scope); }
          printRows.push(...report.printSupervisors.map(row => ({ ...row, generalSupervisorId: scope.id, generalSupervisorName: name })));
          detailRows.push(...report.printDetailRows.map(row => ({ ...row, generalSupervisorId: scope.id, generalSupervisorName: name })));
        }
        setAssignmentTotals(totals);
        setSupervisors(screenRows);
        setScreenSupervisorScopes(scopes);
        setPrintGeneralSupervisors(options);
        setPrintSupervisors(printRows);
        setPrintDetailRows(detailRows);
        setPrintFormationUsers(formationUsers.map(row => {
          const scope = ownerScopes.get(row.id);
          return scope ? { ...row, generalSupervisorId: scope.id } : row;
        }));
      } else {
      const generalSupervisors = new Map(usersData
        .filter((u) => (branchRoles.get(u.id)?.role ?? u.role) === 'general_supervisor')
        .map((u) => [u.id, { id: u.id, name: u.name }]));
      if (user!.role === 'general_supervisor') {
        generalSupervisors.set(user!.id, { id: user!.id, name: user!.name });
      }
      // The calculator's legacy supervisor rows flatten intermediate management
      // levels. Rebuild only the screen rows per general supervisor, using the
      // same calculator and the same authorized users/payments. Keep the original
      // grand totals and the entire print calculation unchanged.
      // A general supervisor can manage other general supervisors. The
      // parent is the report owner, not one of the selectable teams when
      // subordinate general-supervisor teams exist. Resolve by branch
      // hierarchy IDs (not names or the logged-in user's role).
      const ancestorGeneralIds = new Set<string>();
      for (const id of generalSupervisors.keys()) {
        const visited = new Set<string>([id]);
        let currentId: string | null = id;
        while (currentId) {
          const candidate = usersById.get(currentId);
          if (!candidate) break;
          const parentId = branchRoles.has(currentId)
            ? branchRoles.get(currentId)!.manager_id : candidate.manager_id;
          if (!parentId || visited.has(parentId)) break;
          visited.add(parentId);
          if (generalSupervisors.has(parentId)) ancestorGeneralIds.add(parentId);
          currentId = parentId;
        }
      }
      for (const id of ancestorGeneralIds) generalSupervisors.delete(id);
      const generalIds = Array.from(generalSupervisors.keys());
      const screenRows = generalIds.length > 1 || (generalIds.length === 1 && generalIds[0] !== user!.id)
        ? (() => {
            const rows: SupervisorSummary[] = [];
            const seen = new Set<string>();
            for (const id of generalIds) {
              const general = usersById.get(id);
              if (!general) continue;
              const scoped = buildMonthlyClosingSummary(
                { id, name: general.name, role: 'general_supervisor' },
                screenUsersData, payments, currentBranchId, branchRoles,
              );
              for (const row of scoped.supervisors) {
                if (!seen.has(row.supervisorId)) {
                  seen.add(row.supervisorId);
                  rows.push(row);
                }
              }
            }
            // Retain rows outside any general-supervisor subtree.
            for (const row of screenSummary.supervisors) {
              let id: string | null = row.supervisorId;
              const visited = new Set<string>();
              let hasGeneral = false;
              while (id && !visited.has(id)) {
                visited.add(id);
                if (generalSupervisors.has(id)) { hasGeneral = true; break; }
                const u = usersById.get(id);
                if (!u) break;
                id = branchRoles.has(id) ? branchRoles.get(id)!.manager_id : u.manager_id;
              }
              if (!hasGeneral && !seen.has(row.supervisorId)) {
                seen.add(row.supervisorId);
                rows.push(row);
              }
            }
            return rows;
          })()
        : screenSummary.supervisors;
      setSupervisors(screenRows);
      // Resolve each visible supervisor to the nearest general supervisor in this branch.
      const screenScopes = new Map<string, { id: string; name: string }>();
      for (const sv of screenRows) {
        let id: string | null = sv.supervisorId;
        const visited = new Set<string>();
        while (id && !visited.has(id)) {
          visited.add(id);
          const candidate = usersById.get(id);
          if (!candidate) break;
          const role = branchRoles.get(id)?.role ?? candidate.role;
          if (role === 'general_supervisor') {
            screenScopes.set(sv.supervisorId, { id, name: candidate.name });
            break;
          }
          id = branchRoles.has(id) ? branchRoles.get(id)!.manager_id : candidate.manager_id;
        }
        // The logged-in supervisor's parent is outside the authorized subtree.
        // Resolve its label from the already fetched manager chain, not from the
        // report's restricted usersMap. Never expand the payment scope.
        if (!screenScopes.has(sv.supervisorId) && signer && user!.role === 'supervisor') {
          screenScopes.set(sv.supervisorId, { id: signer.id, name: signer.name });
        }
      }
      setScreenSupervisorScopes(screenScopes);
      setPrintGeneralSupervisors(Array.from(generalSupervisors.values()));
      // The legacy print summary can contain one flattened row for a higher
      // manager. Build each general supervisor's report from that supervisor's
      // own subtree so selecting one never includes the other team's totals.
      const scopedPrintRows = generalIds.length > 1 || (generalIds.length === 1 && generalIds[0] !== user!.id)
        ? generalIds.flatMap((id) => {
            const general = usersById.get(id);
            if (!general) return [];
            const scoped = buildMonthlyClosingSummary(
              { id, name: general.name, role: 'general_supervisor' },
              printUsersData, payments, currentBranchId, branchRoles,
            );
            return scoped.printSupervisors.map((row) => ({
              ...row, generalSupervisorId: id, generalSupervisorName: general.name,
            }));
          })
        : printSupervisorsWithSigner;
      setPrintSupervisors(scopedPrintRows);
      setPrintDetailRows(printSummary.printDetailRows);
      setPrintFormationUsers(formationUsers);
      }

    } catch (err) {
      console.error('Error loading monthly closing data:', err);
      if (current()) setLoadError('تعذر التحقق من اكتمال بيانات الإقفال. أعد التحميل قبل الطباعة أو الاعتماد.');
    } finally {
      if (current()) { setLoading(false); setHasLoadedOnce(true); }
    }
  }, [user, selectedMonth, currentBranchId, contextKey, requestGuard, operationalMonth.ready]);

  useEffect(() => { if (user && canView) void loadData(); return requestGuard.invalidate; }, [user, canView, loadData, requestGuard]);

  useReconnectRefetch(() => { if (user && canView) loadData(); });

  // ── toggle / close / open ──────────────────────────────
  const toggleSupervisor = (id: string) =>
    setExpandedSupervisors(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleGroup = (id: string) =>
    setExpandedGroups(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAgent = (id: string) =>
    setExpandedAgents(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const handleConfirmAction = async () => {
    if (!user || !canClose || !ready) return;
    setProcessing(true);
    try {
      const monthStr = format(selectedMonth, 'yyyy-MM-dd');
      if (confirmAction === 'close') {
        await closeMonth(monthStr, user.id);
      } else {
        await openMonth(monthStr, user.id);
      }
      setShowConfirmModal(false);
      loadData();
    } catch (err) {
      console.error(err);
      notify.error('حدث خطأ أثناء العملية');
    } finally {
      setProcessing(false);
    }
  };

  const generalSupervisorOptions = (() => {
    const options = new Map<string, string>(printGeneralSupervisors.map((sv) => [sv.id, sv.name]));
    // Do not reintroduce the parent general supervisor from historical
    // detail rows when subordinate teams have already been identified.
    if (options.size === 0) {
      for (const sv of printSupervisors) if (sv.generalSupervisorId) options.set(sv.generalSupervisorId, sv.generalSupervisorName || sv.name);
      for (const row of printDetailRows) if (row.generalSupervisorId) options.set(row.generalSupervisorId, row.generalSupervisorName || options.get(row.generalSupervisorId) || 'مراقبة عامة');
    }
    return Array.from(options, ([id, name]) => ({ id, name }));
  })();

  const handlePrintClick = () => {
    if (!ready) return;
    // نفتح مودال إدخال اسم الفرع وتاريخ التقفيل، ونجهّز تاريخ افتراضي
    // (نفس المنطق القديم: تاريخ التقفيل الفعلي لو الشهر مُقفَّل، وإلا النهاردة)
    const defaultDate = closingRecord?.closed_at
      ? format(new Date(closingRecord.closed_at), 'yyyy-MM-dd')
      : format(new Date(), 'yyyy-MM-dd');
    setPrintClosingDate(defaultDate);
    setSelectedGeneralSupervisorId(generalSupervisorOptions.length === 1 ? generalSupervisorOptions[0].id : '');
    const selectedMembership = branchMemberships.find((membership) => membership.branchId === currentBranchId);
    const current = printBranches.find((b) => b.id === currentBranchId);
    if (currentBranchId) {
      setBranchName(selectedMembership?.branchName || current?.name || '');
    } else if (current) {
      setBranchName((prev) => prev || current.name);
    }
    setShowPrintModal(true);
  };

  const handleConfirmPrint = () => {
    if (!ready || (generalSupervisorOptions.length > 1 && !selectedGeneralSupervisorId)) return;
    // التقرير المطبوع (PrintReport) موجود فعلاً دايمًا فى الصفحة (مخفي إلا
    // وقت الطباعة عبر class="hidden print:block")، وبياخد قيم الفرع/تاريخ
    // التقفيل الحالية مباشرة كـ props. فبنقفل مودال الإعداد بس، ونستدعي
    // طباعة المتصفح الحقيقية (نفس الأسلوب المستخدم فعلاً وشغال فى صفحات
    // تانية زي تحصيل السنة الثانية) — ده بيرسم النص العربي صح تمامًا لأنه
    // محرك الرسم الأصلي بتاع المتصفح، عكس أي تصوير بالـ html2canvas.
    setShowPrintModal(false);
    setTimeout(() => printWithTitle(printFileName), 100);
  };

  // اسم ملف موحّد للطباعة/حفظ PDF وللصور — عشان الاتنين ينزلوا بنفس الاسم
  const printFileName = `تقفيل-${format(selectedMonth, 'MMMM yyyy', { locale: ar })}${branchName ? `-${branchName}` : ''}`;

  /**
   * حفظ نفس التقرير المطبوع كصور PNG بدل الطباعة.
   *
   * بنستخدم نفس عنصر PrintReport الموجود فى الصفحة (المخفي بـhidden
   * print:block) كمصدر للتصوير — فالصورة تطلع مطابقة للورق بالظبط. الأداة
   * بتاخد نسخة منه فى مسرح مؤقت وتقسّمه صور بعدد صفحات الورق، والصفحة
   * الأصلية مابتتأثرش خالص. تفاصيل التنفيذ فى src/lib/saveAsImage.ts.
   */
  const handleSaveImage = async () => {
    if (savingImage || !ready) return;
    setSavingImage(true);
    try {
      const result = await saveElementAsImages(printReportRef.current, {
        fileName: printFileName,
      });
      setShowPrintModal(false);
      notify.success(
        result.pages > 1
          ? `تم حفظ التقرير فى ${result.pages} صور PNG`
          : 'تم حفظ التقرير كصورة PNG'
      );
    } catch (error) {
      console.error('save closing report as image failed:', error);
      notify.error('تعذّر حفظ التقرير كصورة. حاول مرة أخرى');
    } finally {
      setSavingImage(false);
    }
  };

  const isCurrentMonth = operationalMonth.isCurrentMonth;
  const grandTotal     = grandProduction + grandCollection;
  const monthLabel     = format(selectedMonth, 'MMMM yyyy', { locale: ar });

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <Lock className="w-16 h-16 text-secondary-300 mb-4" />
        <p className="text-secondary-500">ليس لديك صلاحية للوصول لهذه الصفحة</p>
      </div>
    );
  }

  if (!operationalMonth.ready) return <OperationalMonthNotice period={operationalMonth} />;

  return (
    <div className="workspace-page workspace-page-monthly-closing space-y-6 animate-fadeIn" ref={printRef}>

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-secondary-900">إقفال الشهر</h2>
          <p className="text-sm text-secondary-500 mt-1">مراجعة الإنتاج الفعلي المسدّد قبل اعتماد الشهر</p>
        </div>
        <button disabled={!ready} onClick={handlePrintClick} className="btn btn-success print:hidden">
          <Printer className="w-4 h-4" />
          <span>طباعة التقرير</span>
        </button>
      </div>

      {/* ── Month Navigator ── */}
      <div className="card print:hidden">
        <div className="flex items-center justify-between">
          <button aria-label="الشهر السابق" onClick={() => setSelectedMonth(m => subMonths(m, 1))} className="btn btn-ghost">
            <ChevronRight className="w-5 h-5" />
          </button>
          <div className="text-center">
            <h3 className="text-lg font-semibold text-secondary-900 flex items-center justify-center gap-2">
              <span>{monthLabel}</span>
              {loading && !isInitialLoading && (
                <span className="w-3 h-3 rounded-full border-2 border-secondary-300 border-t-primary-500 animate-spin" />
              )}
            </h3>
            <div className="flex items-center justify-center gap-2 mt-1">
              {!ready ? (<span className="badge badge-warning">{loading ? 'جاري التحقق من بيانات الشهر' : 'حالة الشهر غير مؤكدة'}</span>) : isClosed ? (
                <span className="badge badge-success flex items-center gap-1">
                  <Lock className="w-3 h-3" /> مُقفَّل ومعتمد
                </span>
              ) : (
                <span className="badge badge-warning flex items-center gap-1">
                  <Unlock className="w-3 h-3" /> مفتوح — قيد المراجعة
                </span>
              )}
            </div>
          </div>
          <button aria-label="الشهر التالي" onClick={() => setSelectedMonth(m => addMonths(m, 1))} disabled={isCurrentMonth} className="btn btn-ghost disabled:opacity-50">
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>
        {user && <ClosingExtensionControl key={format(selectedMonth, 'yyyy-MM-dd')} month={format(selectedMonth, 'yyyy-MM-dd')} userId={user.id} canManage={!!canClose} closed={isClosed} ready={ready} onSaved={loadData} />}
      </div>

      <LoadNotice message={loadError} loading={loading} onRetry={() => void loadData()} />
      {isInitialLoading ? (
        <div className="flex items-center justify-center h-48">
          {loadError ? <p className="text-secondary-500">لم يتم تحميل تقرير موثوق لهذا الشهر.</p> : <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />}
        </div>
      ) : (
        <>
          {/* ── Totals ── */}
          {assignmentTotals.size === 0 && (
          <div className="closing-summary-grid grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4 print:hidden">
            <div className="card bg-success-50 border border-success-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-success-100 flex items-center justify-center flex-shrink-0">
                  <TrendingUp className="w-5 h-5 text-success-600" />
                </div>
                <div>
                  <p className="text-xs text-secondary-500">الإنتاج الجديد</p>
                  <p className="text-lg font-bold text-success-700">{fmt(grandProduction)}</p>
                </div>
              </div>
            </div>
            <div className="card bg-info-50 border border-info-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-info-100 flex items-center justify-center flex-shrink-0">
                  <FileText className="w-5 h-5 text-info-600" />
                </div>
                <div>
                  <p className="text-xs text-secondary-500">التحصيل الدوري</p>
                  <p className="text-lg font-bold text-info-700">{fmt(grandCollection)}</p>
                </div>
              </div>
            </div>
            <div className="card bg-primary-50 border border-primary-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                  <Users className="w-5 h-5 text-primary-600" />
                </div>
                <div>
                  <p className="text-xs text-secondary-500">الإجمالي الكلي</p>
                  <p className="text-lg font-bold text-primary-700">{fmt(grandTotal)}</p>
                </div>
              </div>
            </div>
          </div>

          )}

          {/* ── Supervisors Tree ── */}
          <div className="space-y-3 print:hidden">

            {Array.from(new Map(supervisors.map((sv) => {
              const scope = screenSupervisorScopes.get(sv.supervisorId);
              return [scope?.id ?? "__unassigned__", scope?.name ?? ""] as const;
            }))).concat(printGeneralSupervisors.filter(s => assignmentTotals.has(s.id) && !supervisors.some(v => screenSupervisorScopes.get(v.supervisorId)?.id === s.id)).map(s => [s.id, s.name] as [string, string])).sort(([a], [b]) => {
              const order = Array.from(assignmentTotals.keys());
              return (order.indexOf(a) < 0 ? 9999 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 9999 : order.indexOf(b));
            }).map(([scopeId, scopeName]) => (
              <section key={scopeId} className="space-y-3">
                {user?.role !== 'supervisor' && scopeName && <h3 className="text-base font-semibold text-primary-700 border-b border-secondary-200 pb-2">المراقبة العامة: {scopeName}</h3>}
                {assignmentTotals.has(scopeId) && (
                  <div className="closing-summary-grid grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4">
                    <div className="card bg-success-50 border border-success-200"><p className="text-xs text-secondary-500">الإنتاج الجديد</p><p className="text-lg font-bold text-success-700">{fmt(assignmentTotals.get(scopeId)!.production)}</p></div>
                    <div className="card bg-info-50 border border-info-200"><p className="text-xs text-secondary-500">التحصيل الدوري</p><p className="text-lg font-bold text-info-700">{fmt(assignmentTotals.get(scopeId)!.collection)}</p></div>
                    <div className="card bg-primary-50 border border-primary-200"><p className="text-xs text-secondary-500">الإجمالي الكلي</p><p className="text-lg font-bold text-primary-700">{fmt(assignmentTotals.get(scopeId)!.production + assignmentTotals.get(scopeId)!.collection)}</p></div>
                  </div>
                )}
            {supervisors.filter((sv) => (screenSupervisorScopes.get(sv.supervisorId)?.id ?? "__unassigned__") === scopeId).sort((a, b) => Number(b.supervisorId === "a715f16f-686b-4522-ac3f-0e7e3bf08453") - Number(a.supervisorId === "a715f16f-686b-4522-ac3f-0e7e3bf08453")).map((sv) => (
              <div key={sv.supervisorId} className="card p-0 overflow-hidden">

                {/* Supervisor row */}
                <button
                  onClick={() => toggleSupervisor(sv.supervisorId)}
                  className="w-full flex items-center justify-between p-4 hover:bg-secondary-50 transition-colors text-right"
                >
                  <div className="flex items-center gap-3">
                    <div className={clsx(
                      'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                      'bg-warning-100 text-warning-700'
                    )}>
                      {sv.supervisorName.charAt(0)}
                    </div>
                    <div>
                      <p className="font-semibold text-secondary-900">{sv.supervisorName}</p>
                      <p className="text-xs text-secondary-500">{ROLE_LABELS[sv.supervisorRole]}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-left hidden sm:block">
                      <p className="text-xs text-secondary-400">إنتاج</p>
                      <p className="text-sm font-medium text-success-600">{fmt(sv.production)}</p>
                    </div>
                    <div className="text-left hidden sm:block">
                      <p className="text-xs text-secondary-400">تحصيل</p>
                      <p className="text-sm font-medium text-info-600">{fmt(sv.collection)}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-xs text-secondary-400">الإجمالي</p>
                      <p className="text-sm font-bold text-primary-700">{fmt(sv.total)}</p>
                    </div>
                    {expandedSupervisors.has(sv.supervisorId)
                      ? <ChevronUp className="w-4 h-4 text-secondary-400 flex-shrink-0" />
                      : <ChevronDown className="w-4 h-4 text-secondary-400 flex-shrink-0" />}
                  </div>
                </button>

                {/* Groups */}
                {expandedSupervisors.has(sv.supervisorId) && (
                  <div className="border-t border-secondary-100">
                    {sv.groups.map((grp) => (
                      <div key={grp.leaderId}>

                        {/* Group row */}
                        <button
                          onClick={() => toggleGroup(grp.leaderId)}
                          className="w-full flex items-center justify-between px-6 py-3 hover:bg-secondary-50 transition-colors text-right border-b border-secondary-50"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                              {grp.leaderName.charAt(0)}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-secondary-800">{grp.leaderName}</p>
                              <p className="text-xs text-secondary-400">{ROLE_LABELS[grp.leaderRole] ?? 'مجموعة'} · {grp.agentCount} وكيل</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <span className="text-xs text-success-600 hidden sm:block">{fmt(grp.production)}</span>
                            <span className="text-xs text-info-600 hidden sm:block">{fmt(grp.collection)}</span>
                            <span className="text-sm font-semibold text-primary-700">{fmt(grp.total)}</span>
                            {expandedGroups.has(grp.leaderId)
                              ? <ChevronUp className="w-3 h-3 text-secondary-400" />
                              : <ChevronDown className="w-3 h-3 text-secondary-400" />}
                          </div>
                        </button>

                        {/* Agents */}
                        {expandedGroups.has(grp.leaderId) && (
                          <div className="bg-secondary-50">
                            {grp.agents.map((agent) => (
                              <AgentRow
                                key={agent.id}
                                agent={agent}
                                expanded={expandedAgents.has(agent.id)}
                                onToggle={() => toggleAgent(agent.id)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

              </section>
            ))}

            {/* Direct agents under current user */}
            {directAgents.length > 0 && (
              <div className="card p-0 overflow-hidden">
                <div className="px-4 py-3 bg-secondary-50 border-b border-secondary-200">
                  <p className="text-sm font-medium text-secondary-600">
                    {directAgents.length === 1 ? directAgents[0].name : 'وكلاء مباشرون'}
                  </p>
                </div>
                {directAgents.map((agent) => (
                  <AgentRow
                    key={agent.id}
                    agent={agent}
                    expanded={expandedAgents.has(agent.id)}
                    onToggle={() => toggleAgent(agent.id)}
                  />
                ))}
              </div>
            )}

            {supervisors.length === 0 && directAgents.length === 0 && (
              <div className="card text-center py-12">
                <FileText className="w-12 h-12 text-secondary-300 mx-auto mb-3" />
                <p className="text-secondary-500">لا توجد مدفوعات مسجّلة لهذا الشهر</p>
              </div>
            )}
          </div>

          {/* ── Close / Open status + actions ── */}
          <div className="card print:hidden">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                {isClosed ? (
                  <div className="flex items-center gap-2 text-success-700">
                    <CheckCircle className="w-5 h-5" />
                    <div>
                      <p className="font-medium">الشهر مُقفَّل ومعتمد</p>
                      {closingRecord && (
                        <p className="text-xs text-secondary-500 mt-0.5">
                          بواسطة: {(closingRecord as any).closed_by?.name} ·{' '}
                          {format(new Date(closingRecord.closed_at), 'dd/MM/yyyy HH:mm')}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 text-warning-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium">الشهر لم يُقفَّل بعد</p>
                      <p className="text-xs text-secondary-500 mt-0.5">
                        راجع الأرقام أعلاه ثم اضغط تقفيل للاعتماد النهائي
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {canClose && (
              <div className="flex gap-3 print:hidden">
                {isClosed ? (
                  <button
                    onClick={() => { setConfirmAction('open'); setShowConfirmModal(true); }}
                    className="btn btn-warning"
                    disabled={!ready || (
                      closingRecord?.closed_by_user_id !== user?.id &&
                      user?.role !== 'super_admin' && user?.role !== 'development_manager')
                    }
                  >
                    <Unlock className="w-4 h-4" />
                    <span>فتح الشهر</span>
                  </button>
                ) : (
                  <button
                    onClick={() => { setConfirmAction('close'); setShowConfirmModal(true); }} disabled={!ready}
                    className="btn btn-white"
                  >
                    <Lock className="w-4 h-4" />
                    <span>تقفيل واعتماد الشهر</span>
                  </button>
                )}
              </div>
              )}
            </div>
          </div>
          {/* ── Structured Print Report (visible only when printing) ── */}
          {ready && <PrintReport
            supervisorName={user?.name || ''}
            supervisorRoleLabel={ROLE_LABELS[user?.role ?? 'supervisor']}
            monthLabel={monthLabel}
            closingDate={printClosingDate ? format(new Date(printClosingDate), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}
            branchName={branchName}
            printSupervisors={printSupervisors}
            printDetailRows={printDetailRows}
            selectedGeneralSupervisorId={selectedGeneralSupervisorId}
            grandProduction={grandProduction}
            grandCollection={grandCollection}
            grandTotal={grandTotal}
            formationUsers={printFormationUsers}
            formationDate={format(startOfMonth(selectedMonth), 'dd/MM/yyyy')}
            containerRef={printReportRef}
          />}
        </>
      )}

      {/* ── Print Modal (اسم الفرع + تاريخ التقفيل قبل الطباعة) ── */}
      {showPrintModal && (
        <PrintSetupModal
          branchName={branchName}
          setBranchName={setBranchName}
          printBranches={printBranches}
          showBranchSelector={!currentBranchId}
          printClosingDate={printClosingDate}
          setPrintClosingDate={setPrintClosingDate}
          generalSupervisorOptions={generalSupervisorOptions}
          selectedGeneralSupervisorId={selectedGeneralSupervisorId}
          setSelectedGeneralSupervisorId={setSelectedGeneralSupervisorId}
          onClose={() => setShowPrintModal(false)}
          onConfirm={handleConfirmPrint}
          onSaveImage={handleSaveImage}
          savingImage={savingImage}
        />
      )}

      {/* ── Confirm Modal ── */}
      {showConfirmModal && (
        <ConfirmActionModal
          confirmAction={confirmAction}
          monthLabel={monthLabel}
          grandProduction={grandProduction}
          grandCollection={grandCollection}
          grandTotal={grandTotal}
          processing={processing}
          onClose={() => setShowConfirmModal(false)}
          onConfirm={handleConfirmAction}
        />
      )}
    </div>
  );
}
