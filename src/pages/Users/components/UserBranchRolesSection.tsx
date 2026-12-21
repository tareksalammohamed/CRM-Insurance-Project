import { friendlyError, getErrorCode } from '../../../lib/errorMessages';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2, Pencil, Check, X as XIcon, Star } from 'lucide-react';
import clsx from 'clsx';
import { ROLE_LABELS, getRoleLevel, type UserRole } from '../../../lib/supabase';
import { useAuth } from '../../../hooks/useAuth';
import { filterVisibleBranches } from '../../../lib/branchVisibility';
import {
  fetchBranches, fetchUserBranchRolesForUser, addUserBranchRole,
  updateUserBranchRole, endUserBranchRole, transferAssignmentSubtreeToBranch,
} from '../../../features/branches/services/branchesService';
import type { Branch, UserBranchRoleRow } from '../../../features/branches/types';

// كل الأدوار — تُستخدم فى تعديل صف موجود بالفعل: لو المستخدم عنده وضع وظيفي
// واحد بس، الصف ده هو وضعه الأساسي، وممكن يكون "وكيل"/"وكيل بريميوم" شرعًا
// (مش وضع إضافي)، فمينفعش نستثنيهم هنا زي شاشة "إضافة وضع جديد".
const ALL_ROLE_OPTIONS = Object.keys(ROLE_LABELS) as UserRole[];

// الوكيل ووكيل بريميوم مقتصرون على فرع واحد فقط (migration 057) — بنستثنيهم
// فقط من قائمة "إضافة وضع جديد" (ADD_ROLE_OPTIONS)، لأن أي وضع يُضاف من هنا
// معناه أكيد إن المستخدم هيبقى له أكتر من فرع، وهو بالظبط الممنوع على
// الوكيل/وكيل بريميوم. نفس القيد المطبّق فى AddExtraRoleModal.tsx.
const currentAssignmentMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const assignmentState = (r: UserBranchRoleRow) => {
  const month = currentAssignmentMonth();
  if (r.valid_from_month > month) return 'future';
  if (r.valid_to_month && r.valid_to_month <= month) return 'history';
  return 'active';
};

const ADD_ROLE_OPTIONS = ALL_ROLE_OPTIONS.filter(
  (r) => r !== 'agent' && r !== 'premium_agent'
);

// قسم "الأوضاع الوظيفية" — يحل محل شاشة الإدارة المؤقتة اللي كانت فى
// features/branches/pages/BranchesAdminPage.tsx (المرحلة الأولى): بيعرض كل
// صفوف هذا المستخدم بالذات فى user_branch_roles، ويسمح بإضافة/تعديل/حذف
// وضع مباشرة من نفس شاشة تعديل المستخدم. الوضع الأساسي (is_primary) بيفضل
// دايمًا مطابق لـ users.role/users.manager_id عبر نفس الـ triggers الموجودة
// فعلاً فى قاعدة البيانات (migration 052) — القسم ده بيدير الأوضاع
// الإضافية بشكل رئيسي، لكن بيسمح بعرض/تعديل الكل لو احتاج الأمر.
export function UserBranchRolesSection({ userId }: { userId: string }) {
  const { user: viewer } = useAuth();
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [roles, setRoles] = useState<UserBranchRoleRow[]>([]);

  const [showAdd, setShowAdd] = useState(false);
  const [newBranchId, setNewBranchId] = useState('');
  const [newRole, setNewRole] = useState<UserRole>(ADD_ROLE_OPTIONS[0]);
  const [newManagerId, setNewManagerId] = useState('');
  const [newManagerAssignmentGroupId, setNewManagerAssignmentGroupId] = useState('');
  const [newAssignmentName, setNewAssignmentName] = useState('');
  const [newTarget, setNewTarget] = useState('0');
  const [newValidFromMonth, setNewValidFromMonth] = useState(new Date().toISOString().slice(0, 7));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole>(ALL_ROLE_OPTIONS[0]);
  const [editManagerId, setEditManagerId] = useState('');
  const [editManagerAssignmentGroupId, setEditManagerAssignmentGroupId] = useState('');
  const [editAssignmentName, setEditAssignmentName] = useState('');
  const [editTarget, setEditTarget] = useState('0');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferManagerAssignmentGroupId, setTransferManagerAssignmentGroupId] = useState('');
  const [transferBranchId, setTransferBranchId] = useState('');
  const [transferSaving, setTransferSaving] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const transferMonth = currentAssignmentMonth();

  // بيعتمد على userId ودور المُشاهد فقط — نفس اللي بيتقرا جوّاه، فالتحميل
  // بيحصل مرة واحدة لكل مستخدم زي ما كان بالظبط.
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, r, allRoles] = await Promise.all([
        fetchBranches(),
        fetchUserBranchRolesForUser(userId),
        import('../../../features/branches/services/branchesService').then(({ fetchUserBranchRoles }) => fetchUserBranchRoles()),
      ]);
      // إخفاء "الفرع الرئيسي" عن أي حد بيعدّل غير سوبر أدمن، حتى من قائمة
      // "إضافة وضع جديد" هنا.
      setBranches(filterVisibleBranches(b, viewer?.role));
      setRoles(r);
      setBranchMembers(allRoles.filter((row) => row.user_id !== userId));
    } catch (err) {
      console.error('Error loading user branch roles:', err);
    } finally {
      setLoading(false);
    }
  }, [userId, viewer?.role]);

  useEffect(() => { load(); }, [load]);

  // المديرين المتاحين للاختيار: أي مستخدم عنده صف فى نفس الفرع، مع تحديد
  // assignment_group_id حتى لا يختلط وضعان للشخص نفسه.
  const [branchMembers, setBranchMembers] = useState<UserBranchRoleRow[]>([]);

  const availableBranchesForNewRole = branches;

  const handleAdd = async () => {
    if (!newBranchId) { setError('اختر الفرع'); return; }
    if (!newAssignmentName.trim()) { setError('اكتب اسم الوضع أو المجموعة'); return; }
    setError(null);
    setSaving(true);
    try {
      await addUserBranchRole({
        userId, branchId: newBranchId, role: newRole,
        managerId: newManagerId || null,
        managerAssignmentGroupId: newManagerAssignmentGroupId || null,
        assignmentName: newAssignmentName,
        target: Number(newTarget) || 0,
        validFromMonth: `${newValidFromMonth}-01`,
        isPrimary: !roles.some((row) => row.is_primary && assignmentState(row) !== 'history'),
      });
      setShowAdd(false);
      setNewBranchId(''); setNewManagerId(''); setNewManagerAssignmentGroupId('');
      setNewAssignmentName(''); setNewTarget('0'); setNewValidFromMonth(new Date().toISOString().slice(0, 7));
      setNewRole(ADD_ROLE_OPTIONS[0]);
      await load();
    } catch (err: unknown) {
      setError(getErrorCode(err) === '23505' ? 'هذا المستخدم لديه بالفعل وضع فى هذا الفرع' : friendlyError(err, 'حدث خطأ أثناء الإضافة'));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (r: UserBranchRoleRow) => {
    setEditingId(r.id);
    setEditRole(r.role);
    setEditManagerId(r.manager_id || '');
    setEditManagerAssignmentGroupId(r.manager_assignment_group_id || '');
    setEditAssignmentName(r.assignment_name || '');
    setEditTarget(String(r.target ?? 0));
  };

  const handleSaveEdit = async (r: UserBranchRoleRow) => {
    setSaving(true);
    try {
      await updateUserBranchRole(r.id, {
        role: editRole,
        managerId: editManagerId || null,
        managerAssignmentGroupId: editManagerAssignmentGroupId || null,
        assignmentName: editAssignmentName,
        target: Number(editTarget) || 0,
        isPrimary: r.is_primary,
      });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(friendlyError(err, 'تعذر تعديل التكليف'));
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async (r: UserBranchRoleRow) => {
    if (!transferManagerAssignmentGroupId) { setTransferError('اختر المدير المباشر أو حدد صراحةً أنه لا يوجد مدير مباشر'); return; }
    const selectedManager = transferManagerAssignmentGroupId !== '__none__'
      ? branchMembers.find((row) =>
          row.assignment_group_id === transferManagerAssignmentGroupId &&
          row.branch_id === transferBranchId &&
          row.valid_from_month <= transferMonth &&
          (!row.valid_to_month || row.valid_to_month > transferMonth)
        )
      : null;
    if (!transferBranchId) { setTransferError('اختر الفرع الجديد'); return; }
    if (transferManagerAssignmentGroupId !== '__none__' && !selectedManager) {
      setTransferError('التكليف الإداري المختار غير صالح أو غير نشط في الفرع الجديد');
      return;
    }
    if (selectedManager && getRoleLevel(selectedManager.role) >= getRoleLevel(r.role)) {
      setTransferError('لا يمكن إسناد التكليف إلى مدير درجته الوظيفية مساوية أو أدنى');
      return;
    }
    setTransferSaving(true);
    setTransferError(null);
    try {
      await transferAssignmentSubtreeToBranch({
        assignmentGroupId: r.assignment_group_id,
        newBranchId: transferBranchId,
        newManagerId: selectedManager?.user_id || null,
        newManagerAssignmentGroupId: selectedManager?.assignment_group_id || null,
        effectiveMonth: transferMonth,
      });
      setTransferringId(null);
      setTransferManagerAssignmentGroupId('');
      setTransferBranchId('');
      await load();
    } catch (err) {
      setTransferError(friendlyError(err, 'تعذر تنفيذ النقل الإداري'));
    } finally {
      setTransferSaving(false);
    }
  };

  const handleEnd = async (r: UserBranchRoleRow) => {
    setDeletingId(r.id);
    try {
      const d = new Date();
      const nextMonth = new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 1)).toISOString().slice(0, 10);
      await endUserBranchRole(r.id, nextMonth);
      await load();
    } catch (err) {
      setError(friendlyError(err, 'تعذر إنهاء التكليف'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="form-group border-t border-secondary-200 pt-4">
      <div className="flex items-center justify-between mb-2">
        <label className="input-label mb-0">الأوضاع الوظيفية (الفروع)</label>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="btn btn-ghost btn-sm text-primary-600"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة وضع</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-secondary-400" />
        </div>
      ) : (
        <div className="space-y-2">
          {!roles.some((r) => assignmentState(r) === 'active') && roles.length > 0 && (
            <p className="text-xs text-secondary-600 py-2">لا يوجد تكليف نشط في الشهر الحالي يمكن نقله.</p>
          )}
          {roles.length === 0 && (
            <p className="text-xs text-secondary-400 py-2">لا توجد أوضاع وظيفية مسجّلة بعد</p>
          )}
          {roles.map((r) => (
            <Fragment key={r.assignment_group_id}>
            <div key={r.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-secondary-200 bg-secondary-50/50">
              {editingId === r.id ? (
                <div className="flex-1 grid grid-cols-2 gap-2">
                  <input value={editAssignmentName} onChange={(e) => setEditAssignmentName(e.target.value)} placeholder="اسم الوضع" className="input-field text-sm py-1" />
                  <input type="number" min="0" step="0.01" value={editTarget} onChange={(e) => setEditTarget(e.target.value)} placeholder="المستهدف الشهري بالجنيه" className="input-field text-sm py-1" />
                  <select value={editRole} onChange={(e) => setEditRole(e.target.value as UserRole)} className="input-field text-sm py-1">
                    {/* لو ده وضعه الوحيد، ممكن يفضل وكيل/وكيل بريميوم عادي. لو
                        عنده أكتر من وضع، لازم نمنع وكيل/وكيل بريميوم هنا كمان
                        (نفس قيد migration 057) عشان مايترفضش من السيرفر. */}
                    {(roles.filter((row) => assignmentState(row) !== 'history').length > 1 ? ADD_ROLE_OPTIONS : ALL_ROLE_OPTIONS).map((ro) => (
                      <option key={ro} value={ro}>{ROLE_LABELS[ro]}</option>
                    ))}
                  </select>
                  <select value={editManagerAssignmentGroupId} onChange={(e) => {
                    const selected = branchMembers.find((x) => x.assignment_group_id === e.target.value);
                    setEditManagerAssignmentGroupId(e.target.value);
                    setEditManagerId(selected?.user_id || '');
                  }} className="input-field text-sm py-1">
                    <option value="">بدون مدير</option>
                    {branchMembers.filter((x) => x.branch_id === r.branch_id && x.valid_from_month <= r.valid_from_month && (!x.valid_to_month || x.valid_to_month > r.valid_from_month)).map((x) => (
                      <option key={x.id} value={x.assignment_group_id}>{x.user?.name} — {x.assignment_name || ROLE_LABELS[x.role]}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="min-w-0">
                  <p className="text-sm font-medium text-secondary-900 flex items-center gap-1.5">
                    {r.assignment_name || r.branch?.name}
                    {r.is_primary && <Star className="w-3.5 h-3.5 text-warning-500 fill-warning-500" />}
                    <span className={clsx('text-[10px] rounded px-1.5 py-0.5', assignmentState(r) === 'active' ? 'bg-success-100 text-success-700' : assignmentState(r) === 'future' ? 'bg-blue-100 text-blue-700' : 'bg-secondary-200 text-secondary-600')}>
                      {assignmentState(r) === 'active' ? 'حالي' : assignmentState(r) === 'future' ? 'مستقبلي' : 'تاريخي'}
                    </span>
                  </p>
                  <p className="text-xs text-secondary-500">
                    {r.assignment_name && r.assignment_name !== r.role ? `${r.assignment_name} · ` : ''}{ROLE_LABELS[r.role]} · {r.branch?.name} · المستهدف: {Number(r.target || 0).toLocaleString('ar-EG')} جنيه
                    {r.manager?.name ? ` · المدير: ${r.manager.name}` : ''} · من ${r.valid_from_month.slice(0, 7)}${r.valid_to_month ? ` إلى ${r.valid_to_month.slice(0, 7)}` : ''}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-1 flex-shrink-0">
                {editingId === r.id ? (
                  <>
                    <button type="button" onClick={() => handleSaveEdit(r)} disabled={saving} className="p-1.5 rounded-lg hover:bg-success-100 text-success-700">
                      <Check className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="p-1.5 rounded-lg hover:bg-secondary-100 text-secondary-500">
                      <XIcon className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    {assignmentState(r) !== 'history' && (
                      <button type="button" onClick={() => startEdit(r)} className="p-1.5 rounded-lg hover:bg-secondary-100 text-secondary-600">
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    {assignmentState(r) === 'active' && (
                      <button type="button" onClick={() => { setTransferringId(transferringId === r.assignment_group_id ? null : r.assignment_group_id); setTransferManagerAssignmentGroupId(''); setTransferBranchId(r.branch_id); setTransferError(null); }} title="نقل إداري" className="btn btn-primary btn-sm whitespace-nowrap">
                        نقل إداري
                      </button>
                    )}
                    {assignmentState(r) === 'active' && !r.is_primary && (
                      <button type="button" onClick={() => handleEnd(r)} disabled={deletingId === r.id}
                        title="إنهاء التكليف مع الاحتفاظ بالسجل التاريخي"
                        className="p-1.5 rounded-lg hover:bg-error-50 text-error-600">
                        {deletingId === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            {transferringId === r.assignment_group_id && assignmentState(r) === 'active' && (
              <div className="mt-2 p-3 rounded-lg border border-primary-200 bg-primary-50/40 space-y-2">
                <p className="text-sm font-semibold text-secondary-900">نقل {r.assignment_name || ROLE_LABELS[r.role]}</p>
                <p className="text-xs text-secondary-600">سينتقل هذا التكليف وجميع التكليفات التابعة له إلى الفرع الجديد. العملاء والوثائق والإصدارات والتحصيلات تظل مرتبطة بسجلاتها الأصلية، وتظهر في نطاق الفرع الجديد من شهر النقل. التقارير السابقة تظل على الفرع القديم.</p>
                <label className="input-label text-xs">الفرع الجديد</label>
                <select value={transferBranchId} onChange={(e) => { setTransferBranchId(e.target.value); setTransferManagerAssignmentGroupId(''); }} className="input-field text-sm">
                  <option value="">اختر الفرع الجديد</option>
                  {branches.filter((b) => b.is_active !== false).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <label className="input-label text-xs">المراقب / التكليف الإداري الجديد</label>
                <select value={transferManagerAssignmentGroupId} onChange={(e) => setTransferManagerAssignmentGroupId(e.target.value)} className="input-field text-sm" disabled={!transferBranchId}>
                  <option value="">اختر المدير المباشر</option>
                  <option value="__none__">بدون مدير مباشر / مسؤول الفرع</option>
                  {branchMembers.filter((m) => m.branch_id === transferBranchId && m.user_id !== r.user_id && m.assignment_group_id !== r.assignment_group_id && (transferBranchId !== r.branch_id || m.assignment_group_id !== r.manager_assignment_group_id) && m.valid_from_month <= transferMonth && (!m.valid_to_month || m.valid_to_month > transferMonth) && getRoleLevel(m.role) < getRoleLevel(r.role)).map((m) => (
                    <option key={m.id} value={m.assignment_group_id}>{m.user?.name || 'مستخدم'} — {m.assignment_name || ROLE_LABELS[m.role]} · {ROLE_LABELS[m.role]} · تكليف #{m.assignment_group_id.slice(0, 6)}</option>
                  ))}
                </select>
                <label className="input-label text-xs">شهر سريان النقل واحتساب التبعية</label>
                <input type="month" value={transferMonth.slice(0, 7)} min={transferMonth.slice(0, 7)} max={transferMonth.slice(0, 7)} disabled className="input-field text-sm opacity-75" />
                <p className="text-[11px] text-secondary-500">النقل يبدأ من أول الشهر التشغيلي الحالي؛ الشهور المقفلة لا تتغير.</p>
                {transferError && <p className="text-xs text-error-600">{transferError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => { setTransferringId(null); setTransferBranchId(''); setTransferManagerAssignmentGroupId(''); }} disabled={transferSaving} className="btn btn-secondary btn-sm">إلغاء</button>
                  <button type="button" onClick={() => handleTransfer(r)} disabled={transferSaving || !transferBranchId || !transferManagerAssignmentGroupId} className="btn btn-primary btn-sm">{transferSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'تأكيد النقل'}</button>
                </div>
              </div>
            )}
            </Fragment>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="mt-3 p-3 rounded-lg border border-primary-200 bg-primary-50/40 space-y-2">
          <select value={newBranchId} onChange={(e) => { setNewBranchId(e.target.value); setNewManagerId(''); }} className="input-field text-sm">
            <option value="">اختر الفرع</option>
            {availableBranchesForNewRole.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input value={newAssignmentName} onChange={(e) => setNewAssignmentName(e.target.value)} placeholder="اسم الوضع/المجموعة (مثال: مجموعة 2)" className="input-field text-sm" />
          <div className="form-group"><label className="input-label text-xs">المستهدف الشهري لهذا الوضع (جنيه)</label><input type="number" min="0" step="0.01" value={newTarget} onChange={(e) => setNewTarget(e.target.value)} className="input-field text-sm" placeholder="0" /></div>
          <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="input-field text-sm">
            {ADD_ROLE_OPTIONS.map((ro) => <option key={ro} value={ro}>{ROLE_LABELS[ro]}</option>)}
          </select>
          <input type="month" value={newValidFromMonth} onChange={(e) => setNewValidFromMonth(e.target.value)} className="input-field text-sm" disabled={!newBranchId} />
          <select value={newManagerAssignmentGroupId} onChange={(e) => {
            const selected = branchMembers.find((x) => x.assignment_group_id === e.target.value);
            setNewManagerAssignmentGroupId(e.target.value);
            setNewManagerId(selected?.user_id || '');
          }} className="input-field text-sm" disabled={!newBranchId}>
            <option value="">بدون مدير مباشر فى هذا الفرع</option>
            {branchMembers.filter((m) => m.branch_id === newBranchId && m.valid_from_month <= `${newValidFromMonth}-01` && (!m.valid_to_month || m.valid_to_month > `${newValidFromMonth}-01`)).map((m) => (
              <option key={m.id} value={m.assignment_group_id}>{m.user?.name} — {m.assignment_name || ROLE_LABELS[m.role]}</option>
            ))}
          </select>
          {error && <p className="text-xs text-error-600">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setShowAdd(false)} className="btn btn-secondary btn-sm">إلغاء</button>
            <button type="button" onClick={handleAdd} disabled={saving} className="btn btn-primary btn-sm">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'إضافة'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
