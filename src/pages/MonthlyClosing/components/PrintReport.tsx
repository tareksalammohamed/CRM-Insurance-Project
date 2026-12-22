import type { Ref, ReactNode } from 'react';
import { ROLE_LABELS, type UserRole } from '../../../lib/supabase';
import { useSettings } from '../../../hooks/useSettings';
import type { SupervisorAgg, PrintDetailRow } from '../types';
import { fmt, last6 } from '../utils';
import { PERSONAL_PRODUCTION_LABEL } from '../business/monthlyClosingCalculator';
import { RecommendationMemo, qualifiesForRecommendationMemo } from './RecommendationMemo';

export interface NewFormationUser {
  id: string;
  name: string;
  role: UserRole;
  managerName?: string;
  generalSupervisorId?: string;
}

// عدد صفوف عمليات السداد في كل صفحة مطبوعة. بنقسّم الصفوف يدويًا لمجموعات
// بدل ما نسيب المتصفح يقسّم جدول واحد طويل على الصفحات، عشان:
// 1) رقم الصفحة يبقى رقم حقيقي بنحسبه إحنا (مش عداد CSS اللي بيفشل
//    ويكتب "١" في كل الصفحات لأنه بيتزوّد مرة واحدة بس مش بيتصفّر لكل صفحة).
// 2) ترويسة كل صفحة (اسم المراقب + الشهر) تتكرر فعليًا فوق كل صفحة، لأنها
//    بقت جزء من <thead> جدول مستقل لكل صفحة، مش اعتماد على تكرار تلقائي
//    لجدول واحد طويل ممكن ما يشتغلش صح مع كل المتصفحات.
const DETAIL_ROWS_PER_PAGE = 16;

// بعض الصفوف بتاخد مساحة أطول من صف عادي فعليًا وقت الطباعة (لو اسم
// العميل طويل وبيتلف على أكتر من سطر جوه عمود "العميل" مثلاً)، فبرضو ممكن
// عدد الصفوف اللي احنا حاسبينه (DETAIL_ROWS_PER_PAGE) يبقى متفائل شوية
// ومينفعش فعليًا على الورقة. عشان كده مش بنعتمد على العدّ بس؛ كل مجموعة
// وكيل (صفوفه + صف إجماليه) بتترسم جوه <tbody> مستقل ليها لوحدها وعليه
// page-break-inside: avoid — فلو حصل واتضح إن المجموعة مش هتِسّع فعليًا
// فى الصفحة الحالية (حتى لو حسابنا قال إنها هتِسّع)، المتصفح نفسه هيلقّف
// المجموعة كاملة (صفوفها + إجماليها) لأول الصفحة اللي بعدها بدل ما يقطّعها.
// ده أمان إضافي فوق الحساب اليدوي، مش بديل عنه.

// عنوان صف "إجمالي" لكل مجموعة فى صفحة تفاصيل عمليات السداد — للوكيل العادي
// بيكتب اسمه مباشرة، لكن لصف "إنتاج شخصي" (رئيس مجموعة أو مراقب فما فوق
// باع/حصّل بنفسه) كان بيكتب "إجمالي إنتاج شخصي" بس من غير ما يوضح اسم صاحبه؛
// دلوقتي بيضيف اسمه الفعلي جنبها (نفس الاسم المكتوب أصلاً فى عمود "رئيس
// المجموعة" أو "المراقب" بتاع نفس الصف).
function subtotalLabel(entry: { supervisorName: string; groupLeaderName: string; agentName: string }): string {
  if (entry.agentName !== PERSONAL_PRODUCTION_LABEL) return entry.agentName;
  const ownerName = entry.groupLeaderName !== PERSONAL_PRODUCTION_LABEL ? entry.groupLeaderName : entry.supervisorName;
  return ownerName ? `${PERSONAL_PRODUCTION_LABEL} — ${ownerName}` : PERSONAL_PRODUCTION_LABEL;
}

// صفوف عمليات السداد بترتيبها الأصلي (مجمّعة أصلاً بالوكيل)، وبعد كل مجموعة
// صفوف تخص نفس الوكيل بنحط صف "إجمالي الوكيل" — عشان يبان إجمالي كل وكيل
// في صفحة التفاصيل نفسها.
type PrintDetailEntry =
  | { kind: 'row'; row: PrintDetailRow }
  | {
      kind: 'subtotal';
      supervisorName: string;
      supervisorRole: PrintDetailRow['supervisorRole'];
      groupLeaderName: string;
      agentName: string;
      groupLevelNote?: string;
      groupLevelIsOwner?: boolean;
      amount: number;
    };

// بنبني كل وكيل كـ"مجموعة" واحدة (صفوفه + صف إجماليه) بدل قائمة مسطّحة،
// عشان صفحة التفاصيل تقدر تتعامل مع كل مجموعة ككتلة واحدة متلاصقة ومتقسّمش
// نصفها فى صفحة والنص التاني فى الصفحة اللي بعدها.
function buildDetailGroups(rows: PrintDetailRow[]): PrintDetailEntry[][] {
  const groups: PrintDetailEntry[][] = [];
  let i = 0;
  while (i < rows.length) {
    const start = i;
    const cur = rows[i];
    const groupEntries: PrintDetailEntry[] = [];
    let sum = 0;
    while (
      i < rows.length &&
      rows[i].supervisorName === cur.supervisorName &&
      rows[i].groupLeaderName === cur.groupLeaderName &&
      rows[i].agentName === cur.agentName
    ) {
      groupEntries.push({ kind: 'row', row: rows[i] });
      sum += rows[i].amount;
      i += 1;
    }
    if (i > start) {
      groupEntries.push({
        kind: 'subtotal',
        supervisorName: cur.supervisorName,
        supervisorRole: cur.supervisorRole,
        groupLeaderName: cur.groupLeaderName,
        agentName: cur.agentName,
        groupLevelNote: cur.groupLevelNote,
        groupLevelIsOwner: cur.groupLevelIsOwner,
        amount: sum,
      });
      groups.push(groupEntries);
    }
  }
  return groups;
}

// بنوزّع مجموعات الوكلاء على صفحات بحجم ثابت، بشرط إن أي مجموعة (صفوف وكيل
// + صف إجماليه) ما تتقسمش على صفحتين: لو المجموعة مش هتكمل فى الصفحة الحالية،
// بتتنقل كاملة لأول الصفحة الجديدة بدل ما تتقطع. الاستثناء الوحيد هو وكيل
// عدد عملياته لوحده أكبر من سعة الصفحة كلها — ده مضطرين نقسّمه فعليًا لأنه
// مش هيتظبط فى صفحة واحدة مهما كانت فاضية.
function paginateDetailGroups(groups: PrintDetailEntry[][], pageSize: number): PrintDetailEntry[][] {
  const pages: PrintDetailEntry[][] = [];
  let current: PrintDetailEntry[] = [];
  for (const group of groups) {
    if (group.length > pageSize) {
      if (current.length > 0) { pages.push(current); current = []; }
      for (let idx = 0; idx < group.length; idx += pageSize) {
        pages.push(group.slice(idx, idx + pageSize));
      }
      continue;
    }
    if (current.length > 0 && current.length + group.length > pageSize) {
      pages.push(current);
      current = [];
    }
    current.push(...group);
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

// بترجع لستة الصفوف المسطّحة بتاعة صفحة واحدة (بعد التقسيم على الصفحات)
// لمجموعات صغيرة، كل مجموعة = صفوف وكيل واحد + صف إجماليه (لو وصل).
// المجموعة دي هي اللي هترتسم جوه <tbody> مستقل بعدين — عشان لو المجموعة
// مش هتِسّع فعليًا فى الصفحة، تتلقّف كاملة للصفحة اللي بعدها بدل ما تتقطّع.
// (فى حالة وكيل عملياته لوحدها أكبر من صفحة كاملة، الصفوف اللي بتوصل آخر
// الصفحة من غير ما توصل لصف الإجمالي بترجع كمجموعة من غير إجمالي — وده
// متوقع، لأنها أصلاً متقسّمة عمدًا لأكتر من صفحة.)
function chunkPageIntoAgentBlocks(entries: PrintDetailEntry[]): PrintDetailEntry[][] {
  const chunks: PrintDetailEntry[][] = [];
  let buffer: PrintDetailEntry[] = [];
  for (const entry of entries) {
    buffer.push(entry);
    if (entry.kind === 'subtotal') {
      chunks.push(buffer);
      buffer = [];
    }
  }
  if (buffer.length > 0) chunks.push(buffer);
  return chunks;
}

// بيرجع بيانات المراقب/رئيس المجموعة/الوكيل بتاعة أي مجموعة (block) —
// بناخدها من صف الإجمالي لو موجود، أو من أول صف عادي لو المجموعة اتقسّمت
// على أكتر من صفحة (حالة نادرة: وكيل عملياته لوحدها أكبر من صفحة). ده مجرد
// قراءة بيانات موجودة أصلاً فى الصفوف، من غير أي حساب جديد.
function blockContext(block: PrintDetailEntry[]): {
  supervisorName: string;
  supervisorRole: PrintDetailRow['supervisorRole'];
  groupLeaderName: string;
  agentName: string;
  groupLevelNote?: string;
  groupLevelIsOwner?: boolean;
} {
  const withFields = block.find((e) => e.kind === 'subtotal') ?? block.find((e) => e.kind === 'row');
  if (!withFields) return { supervisorName: '', supervisorRole: 'supervisor', groupLeaderName: '', agentName: '' };
  return withFields.kind === 'subtotal'
    ? withFields
    : withFields.row;
}

// ─── Print Report (structured, print-only) ────────────────
// يظهر فقط عند الطباعة — صفحة تجميعات أولى (هيكل إداري بحت) ثم صفحات تفاصيل العمليات المسددة
export function PrintReport({
  supervisorName, supervisorRoleLabel, monthLabel, closingDate, branchName,
  printSupervisors, printDetailRows, formationUsers, formationDate,
  grandProduction, grandCollection, grandTotal, selectedGeneralSupervisorId,
  containerRef,
}: {
  supervisorName: string;
  supervisorRoleLabel: string;
  monthLabel: string;
  closingDate: string;
  branchName?: string;
  printSupervisors: SupervisorAgg[];
  printDetailRows: PrintDetailRow[];
  formationUsers?: NewFormationUser[];
  formationDate?: string;
  grandProduction: number;
  grandCollection: number;
  grandTotal: number;
  selectedGeneralSupervisorId?: string;
  /** يمسك بعنصر التقرير نفسه عشان "حفظ كصورة" يقدر يصوّره كما هو */
  containerRef?: Ref<HTMLDivElement>;
}) {
  const { branding } = useSettings();
  const scopedPrintSupervisors = selectedGeneralSupervisorId ? printSupervisors.filter((sv) => sv.generalSupervisorId === selectedGeneralSupervisorId) : printSupervisors;
  const scopedPrintDetailRows = selectedGeneralSupervisorId ? printDetailRows.filter((row) => row.generalSupervisorId === selectedGeneralSupervisorId) : printDetailRows;
  // The aggregation rows describe individual supervisors, not the general
  // supervisor. Resolve the report heading from the owning general supervisor.
  const selectedGeneralSupervisorName =
    scopedPrintSupervisors.find((sv) => sv.generalSupervisorId === selectedGeneralSupervisorId && sv.generalSupervisorName)?.generalSupervisorName
    || scopedPrintDetailRows.find((row) => row.generalSupervisorId === selectedGeneralSupervisorId && row.generalSupervisorName)?.generalSupervisorName
    || (supervisorRoleLabel === ROLE_LABELS.general_supervisor ? supervisorName : undefined);
  const scopedFormationUsers = selectedGeneralSupervisorId ? (formationUsers || []).filter((u) => u.generalSupervisorId === selectedGeneralSupervisorId) : (formationUsers || []);
  const reportGrandProduction = selectedGeneralSupervisorId ? scopedPrintDetailRows.filter((row) => row.type === 'new').reduce((sum, row) => sum + row.amount, 0) : grandProduction;
  const reportGrandCollection = selectedGeneralSupervisorId ? scopedPrintDetailRows.filter((row) => row.type === 'collection').reduce((sum, row) => sum + row.amount, 0) : grandCollection;
  const reportGrandTotal = selectedGeneralSupervisorId ? reportGrandProduction + reportGrandCollection : grandTotal;

  // صفحة التجميعات بقت دايمًا صفحة واحدة بس (مهما كان عدد المراقبين
  // العامين/المراقبين/رؤساء المجموعات)، فبنحسب هنا "مستوى تصغير" تلقائي
  // (0 = الحجم العادي، 1/2/3 = أصغر فأصغر) على حسب إجمالي عدد الصفوف
  // الفعلي اللي هتتعرض، عشان الجداول والخطوط تصغر وتسّع فى الصفحة بدل ما
  // تتقسم على أكتر من صفحة. كل مراقب بياخد صفين ثابتين (اسمه + صف
  // الإجمالي) بالإضافة لصف لكل رئيس مجموعة تابع له (أو صف واحد لو مفيش
  // رؤساء مجموعات، زي رسالة "لا توجد مجموعات").
  const visibleSupervisors = scopedPrintSupervisors.filter((sv) => !sv.isSelfReport);
  const totalAggRows = visibleSupervisors.reduce(
    (sum, sv) => sum + 2 + Math.max(sv.groupLeaders.length, 1),
    0
  );
  const aggTier = totalAggRows <= 16 ? 0 : totalAggRows <= 26 ? 1 : totalAggRows <= 40 ? 2 : 3;
  const aggTierClass = aggTier === 0 ? '' : ` pr-agg-tier-${aggTier}`;
  const aggBlockGap = [10, 6, 4, 2][aggTier];
  // صفحة التجميعات صفحة واحدة دايمًا الآن، فصفحات التفاصيل بعدها بتبدأ
  // ترقيمها بعد عدد صفحات التجميعات + مذكرات التوصية (لو فيه).
  // مذكرة "صرف فرق التنسيب" التلقائية: صفحة إضافية مستقلة لكل مراقب مستوفٍ
  // للشرطين (راجع RecommendationMemo.tsx) — بدون أي تأثير على أي حساب أو
  // صف موجود فى صفحة التجميعات نفسها.
  const memoSupervisors = scopedPrintSupervisors.filter(qualifiesForRecommendationMemo);
  const selectedFormationUsers = scopedFormationUsers;
  // التشكيل وورقة فرق التنسيب تأتيان في نهاية ملف التقفيل، بعد صفحات التفاصيل.
  const totalAggPages = 1;

  return (
    <div ref={containerRef} className="hidden print:block print-report" dir="rtl">
      <style>{`
        @media print {
          @page { size: A4; margin: 16mm 12mm 14mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
        .print-report {
          font-family: 'Tahoma', 'Segoe UI', 'Arial', sans-serif;
          color: #1f2937;
          font-size: 11.5px;
          line-height: 1.5;
        }
        .print-report .pr-page-break { page-break-before: always; break-before: page; }
        /* تصغير خفيف لصفحات التفاصيل حتى يظل التذييل/سطر الترقيم داخل نفس الصفحة
           بدل أن يدفعه المتصفح إلى صفحة جديدة عند امتلاء الجدول. */
        .print-report .pr-detail-page { zoom: 0.96; page-break-inside: avoid; break-inside: avoid; }
        .print-report .pr-detail-page .pr-footer { page-break-inside: avoid; break-inside: avoid; }

        .print-report table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .print-report th, .print-report td { border: 1px solid #d8dce1; padding: 6px 8px; text-align: center; }
        .print-report th {
          background: #15803d;
          color: #fff;
          font-weight: 700;
          letter-spacing: 0.2px;
        }
        .print-report tbody tr:nth-child(even) { background: #f7f9f7; }

        /* ترويسة الشركة والعنوان */
        .print-report .pr-company { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 6px; }
        .print-report .pr-company img { width: 52px; height: 52px; object-fit: contain; }
        .print-report .pr-company span { font-size: 20px; font-weight: 800; color: #15803d; letter-spacing: 0.3px; }
        .print-report .pr-title { text-align: center; font-size: 19px; font-weight: 800; color: #14532d; margin-bottom: 2px; }
        .print-report .pr-sub { text-align: center; font-size: 11.5px; color: #6b7280; margin-bottom: 12px; font-weight: 500; }
        .print-report .pr-title-rule { height: 3px; width: 64px; background: #16a34a; border-radius: 2px; margin: 6px auto 14px; }

        .print-report .pr-meta {
          display: flex; justify-content: space-between; font-size: 11.5px;
          margin-bottom: 12px; padding: 8px 12px; background: #f0fdf4;
          border: 1px solid #bbf7d0; border-radius: 6px;
          width: 100%; box-sizing: border-box;
        }
        .print-report .pr-meta b { color: #166534; }
        /* نسخة بدون flex من شريط الشركة/الشعار، مخصّصة لترويسة صفحات
           التفاصيل (عنوان التقرير فوق كل صفحة) */
        .print-report .pr-company-flat {
          text-align: center; margin-bottom: 4px;
        }
        .print-report .pr-company-flat img {
          width: 40px; height: 40px; object-fit: contain;
          vertical-align: middle; margin-left: 8px;
        }
        .print-report .pr-company-flat span {
          font-size: 16px; font-weight: 800; color: #15803d;
          letter-spacing: 0.3px; vertical-align: middle;
        }
        .print-report .pr-detail-title-row th,
        .print-report .pr-detail-meta-row th { width: auto; }

        .print-report .pr-sup-name {
          font-weight: 800; font-size: 12.5px; color: #14532d;
          padding: 4px 2px; border-bottom: 1.5px solid #16a34a; margin: 10px 0 5px;
        }
        .print-report .pr-group-row td:first-child { text-align: right; font-weight: 600; }
        .print-report .pr-role-note { font-size: 10.5px; font-weight: 700; color: #1f2937; margin-top: 1px; }
        .print-report .pr-totals-row td { font-weight: 800; background: #dcfce7 !important; color: #14532d; }
        .print-report .pr-agent-subtotal-row td {
          font-weight: 800; background: #d1fae5 !important; color: #065f46;
          text-align: right; padding-right: 12px;
          border-top: 1px solid #6ee7b7; border-bottom: 2.5px solid #059669 !important;
        }
        .print-report .pr-agent-subtotal-row td:last-child { text-align: center; }

        .print-report .pr-grand-box {
          border: 1.5px solid #16a34a; border-radius: 8px;
          padding: 12px 16px; margin-top: 18px; background: #f9fafb;
        }
        .print-report .pr-grand-box .row { display:flex; justify-content: space-between; padding: 3px 0; font-size: 12.5px; color: #374151; }
        .print-report .pr-grand-box .row.total {
          font-weight: 800; font-size: 15px; color: #14532d;
          border-top: 1px dashed #86efac; margin-top: 5px; padding-top: 8px;
        }

        /* تصغير تلقائي لصفحة التجميعات حسب حجم البيانات (محسوب فى
           الكومبوننت من عدد الصفوف الفعلي عبر aggTier)، عشان الصفحة
           تفضل صفحة واحدة بس مهما زاد عدد المراقبين/رؤساء المجموعات،
           بدل ما تتقسم على أكتر من صفحة. */
        .print-report .pr-agg-tier-1 { font-size: 10px; }
        .print-report .pr-agg-tier-1 .pr-title { font-size: 16px; }
        .print-report .pr-agg-tier-1 .pr-sub { font-size: 10px; margin-bottom: 8px; }
        .print-report .pr-agg-tier-1 .pr-meta { font-size: 10px; padding: 5px 10px; margin-bottom: 8px; }
        .print-report .pr-agg-tier-1 .pr-sup-name { font-size: 11px; }
        .print-report .pr-agg-tier-1 .pr-role-note { font-size: 9px; }
        .print-report .pr-agg-tier-1 th, .print-report .pr-agg-tier-1 td { padding: 4px 6px; }
        .print-report .pr-agg-tier-1 .pr-grand-box { padding: 8px 12px; margin-top: 10px; }
        .print-report .pr-agg-tier-1 .pr-grand-box .row { font-size: 11px; padding: 2px 0; }
        .print-report .pr-agg-tier-1 .pr-grand-box .row.total { font-size: 13px; padding-top: 6px; }

        .print-report .pr-agg-tier-2 { font-size: 8.5px; }
        .print-report .pr-agg-tier-2 .pr-company img { width: 38px; height: 38px; }
        .print-report .pr-agg-tier-2 .pr-company span { font-size: 15px; }
        .print-report .pr-agg-tier-2 .pr-title { font-size: 13px; margin-bottom: 1px; }
        .print-report .pr-agg-tier-2 .pr-sub { font-size: 8.5px; margin-bottom: 5px; }
        .print-report .pr-agg-tier-2 .pr-title-rule { margin: 4px auto 8px; }
        .print-report .pr-agg-tier-2 .pr-meta { font-size: 8.5px; padding: 4px 8px; margin-bottom: 5px; }
        .print-report .pr-agg-tier-2 .pr-sup-name { font-size: 9.5px; }
        .print-report .pr-agg-tier-2 .pr-role-note { font-size: 8px; }
        .print-report .pr-agg-tier-2 th, .print-report .pr-agg-tier-2 td { padding: 2px 4px; }
        .print-report .pr-agg-tier-2 .pr-grand-box { padding: 6px 10px; margin-top: 6px; }
        .print-report .pr-agg-tier-2 .pr-grand-box .row { font-size: 9.5px; padding: 1px 0; }
        .print-report .pr-agg-tier-2 .pr-grand-box .row.total { font-size: 11px; padding-top: 4px; margin-top: 3px; }

        .print-report .pr-agg-tier-3 { font-size: 7.2px; }
        .print-report .pr-agg-tier-3 .pr-company img { width: 30px; height: 30px; }
        .print-report .pr-agg-tier-3 .pr-company span { font-size: 12px; }
        .print-report .pr-agg-tier-3 .pr-title { font-size: 11px; margin-bottom: 1px; }
        .print-report .pr-agg-tier-3 .pr-sub { font-size: 7.2px; margin-bottom: 3px; }
        .print-report .pr-agg-tier-3 .pr-title-rule { height: 2px; width: 46px; margin: 3px auto 5px; }
        .print-report .pr-agg-tier-3 .pr-meta { font-size: 7.2px; padding: 3px 6px; margin-bottom: 3px; }
        .print-report .pr-agg-tier-3 .pr-sup-name { font-size: 8px; }
        .print-report .pr-agg-tier-3 .pr-role-note { font-size: 7px; }
        .print-report .pr-agg-tier-3 th, .print-report .pr-agg-tier-3 td { padding: 1px 3px; }
        .print-report .pr-agg-tier-3 .pr-grand-box { padding: 4px 8px; margin-top: 4px; }
        .print-report .pr-agg-tier-3 .pr-grand-box .row { font-size: 8px; padding: 0; }
        .print-report .pr-agg-tier-3 .pr-grand-box .row.total { font-size: 9.5px; padding-top: 3px; margin-top: 2px; }

        /* مذكرة "صرف فرق التنسيب" التلقائية — نفس هوية التقرير البصرية
           (نفس الألوان/الخط)، بتخطيط خطاب رسمي بسيط. */
        .print-report .pr-memo-page {
          direction: rtl; padding-top: 10mm; min-height: 250mm;
          box-sizing: border-box; position: relative;
        }
        .print-report .pr-memo-title {
          text-align: center; font-size: 19px; font-weight: 800;
          color: #14532d; margin: 8px 0 1px;
        }
        .print-report .pr-memo-sub {
          text-align: center; font-size: 11.5px; color: #6b7280;
          margin-bottom: 8px; font-weight: 500;
        }
        .print-report .pr-memo-title-rule {
          height: 3px; width: 64px; background: #16a34a;
          border-radius: 2px; margin: 6px auto 18px;
        }
        .print-report .pr-memo-salutation {
          font-size: 13px; font-weight: 700; color: #14532d;
          text-align: right; margin: 22px 0 26px;
        }
        .print-report .pr-memo-greeting { font-size: 12px; margin-bottom: 22px; }
        .print-report .pr-memo-body {
          font-size: 12.5px; line-height: 2.1; text-align: justify; margin-bottom: 34px;
        }
        .print-report .pr-memo-body b { color: #14532d; }
        .print-report .pr-memo-closing { font-size: 12px; margin-bottom: 64px; }
        .print-report .pr-memo-sign-block {
          text-align: right; width: 210px; margin-right: auto;
        }
        .print-report .pr-memo-sign-label { font-size: 11.5px; font-weight: 700; margin-bottom: 2px; }
        .print-report .pr-memo-sign-role { font-size: 11.5px; font-weight: 700; margin-bottom: 2px; }
        .print-report .pr-memo-sign-name { font-size: 12.5px; font-weight: 800; color: #14532d; margin-bottom: 4px; }
        .print-report .pr-memo-signature-slot {
          width: 190px; height: 48px; display: flex; align-items: center;
          justify-content: flex-start; margin: 0 0 4px;
          overflow: hidden;
        }
        .print-report .pr-memo-sign-img {
          display: block; width: 170px; height: 42px;
          object-fit: contain; object-position: right center;
        }
        .print-report .pr-memo-sign-line {
          width: 200px; border-bottom: 1.3px solid #9ca3af; height: 42px; margin-bottom: 6px;
        }
        .print-report .pr-memo-sign-date {
          display: block; width: 190px; margin-top: 2px;
          text-align: center; font-size: 10px; color: #6b7280;
        }

        /* جدول التفاصيل: عنوان التقرير ورأس الجدول يتكرران تلقائياً في كل صفحة مطبوعة */
        .print-report .pr-detail-table thead { display: table-header-group; }
        .print-report .pr-detail-table tfoot { display: table-footer-group; }
        .print-report .pr-detail-table tr { page-break-inside: avoid; }
        /* كل مجموعة وكيل (صفوفه + صف إجماليه) بتترسم فى tbody مستقل، وممنوع
           يتقسّم على صفحتين — لو مش هيسّع فى الصفحة الحالية بيتلقّف كامل
           لأول الصفحة اللي بعدها (شوف تعليق DETAIL_ROWS_PER_PAGE فوق). */
        .print-report .pr-detail-table tbody.pr-agent-block {
          page-break-inside: avoid; break-inside: avoid;
        }
        /* فاصل سميك واضح بين كل كتلة وكيل واللي بعدها — بيبان حتى لو
           الطباعة أبيض وأسود بحت (مش بيعتمد على لون)، عشان العين توقف
           فورًا عند بداية كل وكيل جديد بدل ما تحس إن الكل "سايح" ورا بعض. */
        .print-report .pr-detail-table tbody.pr-agent-block:not(:first-of-type) > tr:first-child > td {
          border-top: 3.5px solid #4b5563 !important;
          padding-top: 9px !important;
        }
        /* خلفية خفيفة متبادلة على مستوى الكتلة (الوكيل) بالكامل، مش على
           مستوى الصف الفردي — كل وكيل تاني بيبان عليه ظل رمادي خفيف
           يميّزه بصريًا عن اللي قبله وبعده كـ"بطاقة" واحدة متكاملة. */
        .print-report .pr-detail-table tbody.pr-agent-block:nth-of-type(even) td {
          background: #eef1f4;
        }
        .print-report .pr-detail-title-row th { background: #fff; border: none; padding: 0 0 4px; }
        .print-report .pr-detail-title-row .pr-title { margin-bottom: 0; }
        .print-report .pr-detail-meta-row th {
          background: #f0fdf4; color: #166534; font-weight: 700;
          border: 1px solid #bbf7d0; font-size: 11.5px;
        }

        /* تسلسل هرمي واضح جوه صفحات التفاصيل: مراقب ← رئيس مجموعة ← وكيل.
           كل مستوى معتمد على 3 حاجات مع بعض (مش اللون بس، عشان يفضل واضح
           حتى فى طباعة أبيض وأسود): 1) درجة غمق الخلفية بتقل كل ما نزلنا
           مستوى، 2) شريط عمودي (border) على يمين الصف بسمك وارتفاع مختلف
           لكل مستوى، 3) حجم خط وإزاحة (padding-right) مختلفين. */
        .print-report .pr-detail-sup-header td {
          background: #15803d !important; color: #fff; font-weight: 800;
          text-align: right; padding: 7px 10px; font-size: 12.5px;
          border-right: 6px solid #14532d !important;
        }
        .print-report .pr-detail-gl-header td {
          background: #94a3b8 !important; color: #1e293b; font-weight: 800;
          text-align: right; padding: 6px 10px; padding-right: 24px; font-size: 11.5px;
          border-right: 5px solid #475569 !important;
        }
        .print-report .pr-detail-agent-header td {
          background: #e2e8f0 !important; color: #1f2937; font-weight: 800;
          text-align: right; padding: 5px 10px; padding-right: 38px; font-size: 11px;
          border-right: 4px solid #94a3b8 !important;
        }
        /* سطر التصنيف تحت الاسم فى صفحات التفاصيل: يوضّح التبعية الحقيقية
           (مثلاً "وكيل يتبع المراقب مباشرة — بدون رئيس مجموعة") بخط أصغر
           وأخف من الاسم عشان الاسم يفضل هو العنصر الأقوى بصريًا. */
        .print-report .pr-level-note {
          margin-top: 2px; font-size: 9.5px; font-weight: 700;
          letter-spacing: 0.1px; opacity: 0.92;
        }
        /* شارة ملوّنة أعلى كل صفحة تفاصيل توضّح فورًا إن الصفحة دي كاملة
           خاصة بقسم "الإنتاج الجديد" أو قسم "التحصيل" — بدل عمود "نوع
           العملية" اللي كان بيتكرر فى كل صف؛ دلوقتي الصفحة نفسها مخصّصة
           لنوع واحد بس فمفيش داعي لعمود إضافي. */
        .print-report .pr-section-tag {
          display: inline-block; margin-top: 4px; padding: 3px 16px;
          border-radius: 12px; font-weight: 800; font-size: 11px; letter-spacing: 0.3px;
        }
        .print-report .pr-section-tag-new { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
        .print-report .pr-section-tag-collection { background: #dbeafe; color: #1d4ed8; border: 1px solid #93c5fd; }

        /* شريط لوني رفيع أعلى جدول كل صفحة تفاصيل، بنفس لون القسم — لمسة
           بصرية إضافية تفرّق صفحات "الإنتاج الجديد" عن صفحات "التحصيل"
           حتى من غير قراءة العنوان (مفيدة وقت تصفح نسخة ورقية سريعًا). */
        .print-report .pr-detail-table.pr-section-new { border-top: 3px solid #16a34a; }
        .print-report .pr-detail-table.pr-section-collection { border-top: 3px solid #2563eb; }

        /* تذييل ثابت أسفل كل صفحة مطبوعة على حدة. بدل الاعتماد على
           عنصر position: fixed واحد بيتكرر تلقائيًا (اللي بيديله رقم صفحة
           غلط لأن الـ counter بيتزوّد مرة واحدة بس مهما عدد الصفحات)،
           بنطبع تذييل مستقل تحت محتوى كل صفحة برقمها الصحيح المحسوب فعليًا. */
        .print-report .pr-formation-page { padding: 18px 20px; page-break-before: always; break-before: page; }
        .print-report .pr-formation-table th { background: #166534; }
        .print-report .pr-formation-table td { padding: 9px 10px; }
        .print-report .pr-formation-note { text-align: center; color: #6b7280; margin: 6px 0 14px; }

        .print-report .pr-footer {
          margin-top: 10px;
          text-align: center; font-size: 9.5px; color: #9ca3af;
          border-top: 1px solid #e5e7eb; padding-top: 4px;
        }

        /* خلفية شفافة (Watermark) بحجم الصفحة تقريبًا — عنصر واحد بس
           بـ position: fixed، مش مكرر يدويًا فوق كل صفحة. عند الطباعة
           الفعلية، عناصر position: fixed بتتكرر تلقائيًا فوق كل صفحة
           مطبوعة (نفس السلوك المستخدم أصلاً فوق فى تعليق التذييل)، فمفيش
           داعي لإضافتها جوه كل صفحة على حدة. z-index سالب + شفافية عالية
           (0.05) يضمنوا إنها تفضل خلفية بحتة تحت كل الجداول والنصوص ومتأثرش
           على قابلية القراءة أو أي تخطيط/ترقيم صفحات موجود حاليًا. */
        .print-report .pr-watermark {
          display: none !important;
          position: fixed;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 150mm;
          height: 150mm;
          object-fit: contain;
          opacity: 0.05;
          z-index: -1;
          pointer-events: none;
        }

        /* نسخة إضافية من الخلفية مخصّصة لصفحة التجميعات (أول صفحة) فقط.
           السبب: عناصر position: fixed فى أغلب المتصفحات وقت الطباعة
           بترسم ابتداءً من الصفحة اللي بعد نقطة تعريفها، مش الصفحة اللي
           هي معرّفة فيها هي نفسها — فالخلفية اللي فوق (fixed) بتظهر صح فى
           كل الصفحات اللي بعد صفحة التجميعات، لكن مش فى صفحة التجميعات
           ذاتها. عشان كده بنضيف نسخة تانية بـ position: absolute (مش
           fixed) فى أول عنصر بالظبط قبل محتوى صفحة التجميعات — دي بترتسم
           فعليًا فى مكانها الطبيعي جوه تدفق الصفحة (يعني صفحة 1 بالظبط)
           بغض النظر عن أي تعامل خاص بالمتصفح مع fixed.
           ملحوظة: النسخة دي معمول لها z-index/opacity/pointer-events زي
           التانية بالظبط، فمفيش أي تأثير على قراءة المحتوى أو أي وظيفة
           طباعة تانية موجودة. */
        .print-report .pr-watermark-page1 {
          display: none !important;
          position: absolute;
          top: 133mm;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 150mm;
          height: 150mm;
          object-fit: contain;
          opacity: 0.05;
          z-index: -1;
          pointer-events: none;
        }
      `}</style>

      {/* ══ صفحة 1: التجميعات (هيكل إداري بحت — بدون تفاصيل عملاء) ══
          دايمًا صفحة واحدة بس — كل المراقبين ورؤساء مجموعاتهم بيترسموا
          ورا بعض من غير أي فاصل صفحات، وحجم الجداول/الخطوط بيصغر تلقائيًا
          (pr-agg-tier-1/2/3) على حسب إجمالي عدد الصفوف عشان يفضل الكل
          داخل صفحة واحدة. */}
      <div className={`pr-agg-section${aggTierClass}`}>
        <div className="pr-company">
          <span>{branding.company_name}</span>
        </div>
        <div className="pr-title">تقرير تقفيل الشهر</div>
        <div className="pr-sub">صفحة التجميعات</div>
        <div className="pr-title-rule" />
        <div className="pr-meta">
          <span><b>{supervisorRoleLabel}:</b> {supervisorName}</span>
          <span><b>الشهر:</b> {monthLabel}</span>
          {branchName && <span><b>الفرع:</b> {branchName}</span>}
          <span><b>تاريخ التقفيل:</b> {closingDate}</span>
        </div>

        {visibleSupervisors.map((sv) => (
          <div key={sv.id} style={{ marginBottom: aggBlockGap }}>
            <div className="pr-sup-name" style={{ margin: `${aggBlockGap - 2}px 0 4px` }}>
              {ROLE_LABELS[sv.role]}: {sv.name}
            </div>
            <table>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '32%' }}>البيان</th>
                  <th scope="col">إجمالي الجديد</th>
                  <th scope="col">إجمالي التحصيل</th>
                  <th scope="col">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {sv.groupLeaders.map((gl) => (
                  <tr key={gl.id} className="pr-group-row">
                    <td>
                      {gl.name}
                      {gl.roleNote && <div className="pr-role-note">({gl.roleNote})</div>}
                    </td>
                    <td>{fmt(gl.production)}</td>
                    <td>{fmt(gl.collection)}</td>
                    <td>{fmt(gl.total)}</td>
                  </tr>
                ))}
                {sv.groupLeaders.length === 0 && (
                  <tr><td colSpan={4}>لا توجد مجموعات لهذا المراقب</td></tr>
                )}
                <tr className="pr-totals-row">
                  <td>إجمالي {sv.name}</td>
                  <td>{fmt(sv.production)}</td>
                  <td>{fmt(sv.collection)}</td>
                  <td>{fmt(sv.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}

        {visibleSupervisors.length === 0 && (
          <p style={{ textAlign: 'center', margin: '20px 0' }}>لا توجد بيانات لهذا الشهر</p>
        )}

        <div className="pr-grand-box">
          <div className="row"><span>إجمالي {selectedGeneralSupervisorName || supervisorRoleLabel} — الإنتاج الجديد</span><span>{fmt(reportGrandProduction)}</span></div>
          <div className="row"><span>إجمالي {selectedGeneralSupervisorName || supervisorRoleLabel} — التحصيل</span><span>{fmt(reportGrandCollection)}</span></div>
          <div className="row total"><span>إجمالي {selectedGeneralSupervisorName || supervisorRoleLabel} — الإجمالي الكلي</span><span>{fmt(reportGrandTotal)}</span></div>
        </div>

        <div className="pr-footer">
          تقرير تقفيل الشهر — {monthLabel} · صفحة 1
        </div>
      </div>

      {/* ══ الصفحة الثانية وما بعدها: عمليات السداد، مقسّمة لصفحات مستقلة ══
          كل صفحة جدول قائم بذاته وله ترويسته الخاصة (اسم المراقب + الشهر)
          ورقم صفحته الصحيح، بدل جدول واحد طويل بيعتمد على تكرار تلقائي
          ممكن يفشل بعد أول صفحة. */}
      {(() => {
        // ══ صفحات التفاصيل بقت قسمين منفصلين تمامًا: "الإنتاج الجديد" لوحده
        // ثم "التحصيل" لوحده — كل قسم له صفحاته الخاصة، ترقيمه المتسلسل،
        // شارته الملوّنة فى رأس كل صفحة، وصف إجماليه الخاص فى آخر صفحة منه.
        // بما إن كل صفحة بقت مخصّصة لنوع واحد بس، اتشال عمود "نوع العملية"
        // اللي كان بيتكرر فى كل صف (بقى غير لازم ومكانه استُغل لتوسعة باقي
        // الأعمدة بدل ما يتزاحموا).
        type SectionKey = 'new' | 'collection';
        const SECTION_META: Record<SectionKey, { label: string; emptyMessage: string; totalLabel: string; tagClass: string; tableClass: string }> = {
          new: {
            label: 'الإنتاج الجديد',
            emptyMessage: 'لا توجد عمليات إنتاج جديد مسجّلة لهذا الشهر',
            totalLabel: 'الإجمالي الكلي — الإنتاج الجديد',
            tagClass: 'pr-section-tag-new',
            tableClass: 'pr-section-new',
          },
          collection: {
            label: 'التحصيل',
            emptyMessage: 'لا توجد عمليات تحصيل مسجّلة لهذا الشهر',
            totalLabel: 'الإجمالي الكلي — التحصيل',
            tagClass: 'pr-section-tag-collection',
            tableClass: 'pr-section-collection',
          },
        };

        function renderSection(rows: PrintDetailRow[], sectionKey: SectionKey, sectionTotal: number, startPageNumber: number, scopeLabel = '', sectionInstanceKey = sectionKey) {
          const meta = SECTION_META[sectionKey];
          const detailGroups = buildDetailGroups(rows);
          const detailPages = paginateDetailGroups(detailGroups, DETAIL_ROWS_PER_PAGE);

          if (detailPages.length === 0) {
            return [(
              <div className="pr-page-break pr-detail-page" key={`${sectionInstanceKey}-empty`}>
                <table className={`pr-detail-table ${meta.tableClass}`}>
                  <thead>
                    <tr className="pr-detail-title-row">
                      <th scope="col" colSpan={4}>
                        <div className="pr-company-flat">
                                          <span>{branding.company_name}</span>
                        </div>
                        <div className="pr-title">تقرير تقفيل الشهر</div>
                        <div className={`pr-section-tag ${meta.tagClass}`}>قسم: {meta.label}</div>
                        {scopeLabel && <div className="pr-detail-meta-row">{scopeLabel}</div>}
                      </th>
                    </tr>
                    <tr className="pr-detail-meta-row">
                      <th scope="col" colSpan={2}>{supervisorRoleLabel}: {supervisorName}</th>
                      <th scope="col" colSpan={2}>الشهر: {monthLabel}{branchName && ` — الفرع: ${branchName}`}</th>
                    </tr>
                    <tr>
                      <th scope="col">العميل</th>
                      <th scope="col">آخر 6 أرقام الوثيقة</th>
                      <th scope="col">رقم القسط</th>
                      <th scope="col">قيمة القسط</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td colSpan={4}>{meta.emptyMessage}</td></tr>
                  </tbody>
                </table>
                <div className="pr-footer">
                  تقرير تقفيل الشهر — {monthLabel} · صفحة {startPageNumber}
                </div>
              </div>
            )];
          }

          return detailPages.map((rowsOnPage, pageIdx) => {
            const pageNumber = pageIdx + startPageNumber;
            const isLastPage = pageIdx === detailPages.length - 1;
            // بنصفّر السياق (آخر مراقب/رئيس مجموعة ظاهر) فى أول كل صفحة، عشان
            // أول مجموعة فى أي صفحة جديدة تظهر ترويستها كاملة دايمًا — القارئ
            // لازم يعرف "أنا تحت مين" من أول نظرة على الصفحة، حتى لو الاستمرارية
            // من نفس المراقب/رئيس المجموعة اللي انتهت بيه الصفحة اللي قبلها.
            let lastSupervisor = '';
            let lastGroupLeader = '';
            return (
              <div className="pr-page-break pr-detail-page" key={`${sectionInstanceKey}-${pageIdx}`}>
                <table className={`pr-detail-table ${meta.tableClass}`}>
                  <thead>
                    <tr className="pr-detail-title-row">
                      <th scope="col" colSpan={4}>
                        <div className="pr-company-flat">
                                          <span>{branding.company_name}</span>
                        </div>
                        <div className="pr-title">تقرير تقفيل الشهر</div>
                        <div className={`pr-section-tag ${meta.tagClass}`}>قسم: {meta.label}</div>
                        {scopeLabel && <div className="pr-detail-meta-row">{scopeLabel}</div>}
                      </th>
                    </tr>
                    <tr className="pr-detail-meta-row">
                      <th scope="col" colSpan={2}>{supervisorRoleLabel}: {supervisorName}</th>
                      <th scope="col" colSpan={2}>الشهر: {monthLabel}{branchName && ` — الفرع: ${branchName}`}</th>
                    </tr>
                    <tr>
                      <th scope="col">العميل</th>
                      <th scope="col">آخر 6 أرقام الوثيقة</th>
                      <th scope="col">رقم القسط</th>
                      <th scope="col">قيمة القسط</th>
                    </tr>
                  </thead>
                  {chunkPageIntoAgentBlocks(rowsOnPage).map((block, blockIdx) => {
                    const ctx = blockContext(block);
                    const showSupervisorHeader = ctx.supervisorName !== lastSupervisor;
                    // "إنتاج شخصي" مش رئيس مجموعة حقيقي — مفيش داعي لسطر مستوى
                    // إضافي ليه، بيتحط مباشرة تحت المراقب/رئيس المجموعة صاحبه.
                    const showGroupLeaderHeader =
                      ctx.groupLeaderName !== PERSONAL_PRODUCTION_LABEL &&
                      (showSupervisorHeader || ctx.groupLeaderName !== lastGroupLeader);
                    lastSupervisor = ctx.supervisorName;
                    lastGroupLeader = ctx.groupLeaderName;
                    return (
                      <tbody className="pr-agent-block" key={blockIdx}>
                        {showSupervisorHeader && (
                          <tr className="pr-detail-sup-header">
                            <td colSpan={4}>{ROLE_LABELS[ctx.supervisorRole]}: {ctx.supervisorName}</td>
                          </tr>
                        )}
                        {showGroupLeaderHeader && (
                          <tr className="pr-detail-gl-header">
                            <td colSpan={4}>
                              {/* الاسم الحقيقي دايمًا — سواء رئيس مجموعة فعلي، أو
                                  صاحب الإنتاج نفسه لما يكون تابعًا لمستوى إدارى
                                  مباشرة (وقتها التصنيف تحته بيوضّح تبعيته). */}
                              {ctx.groupLevelIsOwner || ctx.groupLevelNote
                                ? ctx.groupLeaderName
                                : `رئيس المجموعة: ${ctx.groupLeaderName}`}
                              {ctx.groupLevelNote && (
                                <div className="pr-level-note">{ctx.groupLevelNote}</div>
                              )}
                            </td>
                          </tr>
                        )}
                        {/* لو الاسم اللى فوق هو صاحب الإنتاج نفسه، مفيش داعى
                            نكرره تانى فى سطر الوكيل تحته مباشرة. */}
                        {!ctx.groupLevelIsOwner && (
                          <tr className="pr-detail-agent-header">
                            <td colSpan={4}>{subtotalLabel(ctx)}</td>
                          </tr>
                        )}
                        {block.map((entry, i) => {
                          if (entry.kind === 'subtotal') {
                            return (
                              <tr key={i} className="pr-agent-subtotal-row">
                                <td colSpan={3}>إجمالي {subtotalLabel(entry)}</td>
                                <td>{fmt(entry.amount)}</td>
                              </tr>
                            );
                          }
                          const r = entry.row;
                          return (
                            <tr key={i}>
                              <td style={{ textAlign: 'right' }}>{r.customerName}</td>
                              <td dir="ltr">{last6(r.policyNumber)}</td>
                              <td>{r.installmentNumber}</td>
                              <td>{fmt(r.amount)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    );
                  })}
                  {isLastPage && (
                    <tfoot>
                      <tr className="pr-totals-row">
                        <td colSpan={3}>{meta.totalLabel}</td>
                        <td>{fmt(sectionTotal)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
                <div className="pr-footer">
                  تقرير تقفيل الشهر — {monthLabel} · صفحة {pageNumber}
                </div>
              </div>
            );
          });
        }

        // تقسيم تفاصيل العمليات على مستوى المراقبة العامة أولاً، ثم نوع العملية.
        // صفحة التجميعات تظل صفحة واحدة مشتركة؛ أما التفاصيل فتبدأ لكل مراقبة عامة
        // في قسم مستقل، مع استمرار ترقيم الصفحات دون إعادة ضبطه.
        const scopeMap = new Map<string, { id: string; name: string; rows: PrintDetailRow[] }>();
        for (const row of scopedPrintDetailRows) {
          const id = row.generalSupervisorId || '__unassigned__';
          if (!scopeMap.has(id)) {
            const summary = visibleSupervisors.find((sv) => sv.generalSupervisorId === id);
            scopeMap.set(id, {
              id,
              name: row.generalSupervisorName || summary?.generalSupervisorName || '',
              rows: [],
            });
          }
          scopeMap.get(id)!.rows.push(row);
        }
        const scopes = Array.from(scopeMap.values());
        // ترتيب المراقبات العامة يطابق ترتيب التجميعات الإدارية، وليس ترتيب
        // أسماء المشرفين أو العملاء داخل تفاصيل العمليات.
        const scopeOrder = Array.from(new Set(
          visibleSupervisors
            .map((sv) => sv.generalSupervisorId)
            .filter((id): id is string => Boolean(id)),
        ));
        const scopesById = new Map(scopes.map((scope) => [scope.id, scope]));
        const scopesInAdminOrder = [
          ...scopeOrder.map((id) => scopesById.get(id)).filter((scope): scope is { id: string; name: string; rows: PrintDetailRow[] } => Boolean(scope)),
          ...scopes.filter((scope) => !scopeOrder.includes(scope.id)),
        ];
        // لو البيانات القديمة لا تحتوي معرّف مراقبة عامة، نحافظ على التقرير
        // القديم بالكامل بدل إسقاط أي عملية أو تغيير إجمالياتها.
        const useGeneralSupervisorScopes = scopes.some((scope) => scope.id !== '__unassigned__')
          && scopes.every((scope) => scope.id !== '__unassigned__');
        const orderedScopes = useGeneralSupervisorScopes ? scopesInAdminOrder : [{
          id: '__all__',
          name: '',
          rows: printDetailRows,
        }];
        const detailPages: ReactNode[] = [];
        let nextPageNumber = totalAggPages + 1;
        for (let scopeIndex = 0; scopeIndex < orderedScopes.length; scopeIndex += 1) {
          const scope = orderedScopes[scopeIndex];
          const scopeLabel = useGeneralSupervisorScopes
            ? `المراقبة العامة رقم ${scopeIndex + 1} — ${scope.name || 'غير محدد'}`
            : '';
          const scopeNewRows = scope.rows.filter((row) => row.type === 'new');
          const scopeCollectionRows = scope.rows.filter((row) => row.type === 'collection');
          const scopeProduction = scopeNewRows.reduce((sum, row) => sum + row.amount, 0);
          const scopeCollection = scopeCollectionRows.reduce((sum, row) => sum + row.amount, 0);
          const newPages = renderSection(
            scopeNewRows, 'new', scopeProduction, nextPageNumber,
            scopeLabel, `${scope.id}-new`,
          );
          detailPages.push(...newPages);
          nextPageNumber += newPages.length;
          const collectionPages = renderSection(
            scopeCollectionRows, 'collection', scopeCollection, nextPageNumber,
            scopeLabel, `${scope.id}-collection`,
          );
          detailPages.push(...collectionPages);
          nextPageNumber += collectionPages.length;
        }

        const detailPageCount = detailPages.length;
        const formationPage = 2 + detailPageCount;
        const memoStartPage = formationPage + (selectedFormationUsers.length > 0 ? 1 : 0);

        return <>
          {detailPages}
          {selectedFormationUsers.length > 0 && (
            <div className="pr-formation-page">
              <div className="pr-company">
                      <span>{branding.company_name}</span>
              </div>
              <div className="pr-title">تشكيل الجهاز الإنتاجي</div>
              <div className="pr-sub">اعتبارًا من {formationDate || '01/—/——'}{branchName && ` — الفرع: ${branchName}`}</div>
              <p className="pr-formation-note">المستخدمون الذين أُنشئت حساباتهم خلال شهر التقفيل ولهم مسددات ظاهرة في التقرير</p>
              <table className="pr-formation-table">
                <thead><tr><th>م</th><th>الاسم</th><th>المسمى الوظيفي</th><th>التبعية</th></tr></thead>
                <tbody>
                  {selectedFormationUsers.map((u, index) => (
                    <tr key={u.id}>
                      <td>{index + 1}</td>
                      <td className="font-semibold">{u.name}</td>
                      <td>{ROLE_LABELS[u.role]}</td>
                      <td>{u.managerName || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="pr-footer">التشكيل · صفحة {formationPage}</div>
            </div>
          )}
          {memoSupervisors.map((sv, idx) => (
            <RecommendationMemo
              key={`memo-${sv.id}`}
              supervisor={sv}
              branchName={branchName}
              monthLabel={monthLabel}
              printDate={closingDate}
              pageNumber={memoStartPage + idx}
            />
          ))}
        </>;
      })()}
    </div>
  );
}
