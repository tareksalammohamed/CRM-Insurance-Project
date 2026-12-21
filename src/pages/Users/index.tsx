import { PageHeader } from '../../components/layout/PageHeader';
import { SearchInput } from '../../components/forms/SearchInput';
import { FilterPicker } from '../../components/forms/FilterPicker';
import { friendlyError } from '../../lib/errorMessages';
import { useNotify } from '../../lib/notify';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useReconnectRefetch } from '../../hooks/useReconnectRefetch';
import { User, UserRole, ROLE_LABELS, getRoleLevel, canManageUsers, canResetOtherUserPassword } from '../../lib/supabase';
import { Plus, Shield } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import clsx from 'clsx';

import { userSchema, passwordSchema, ROLES, type UserFormData, type PasswordFormData } from './types';
import { getAllowedManagers, getCreatableRoles } from './business/roleHierarchy';
import {
  fetchAllUsers, fetchUsersPage, saveUser, changeUserPassword, toggleUserActive, softDeleteUser,
} from './services/usersService';
import { fetchUserBranchRolesForUser, fetchBranches } from '../../features/branches/services/branchesService';
import type { UserBranchRoleRow, Branch } from '../../features/branches/types';
import { UsersGrid } from './components/UsersGrid';
import { UserFormModal } from './components/UserFormModal';
import { PasswordModal } from './components/PasswordModal';
import { UserDetailsModal } from './components/UserDetailsModal';
import { DeleteUserModal } from './components/DeleteUserModal';

type StatusFilter = 'all' | 'active' | 'inactive';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all',      label: 'الكل' },
  { value: 'active',   label: 'نشط' },
  { value: 'inactive', label: 'غير نشط' },
];

// ────────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────────
export function Users() {
  const { user } = useAuth();
  const notify = useNotify();

  // ── state ──────────────────────────────────────────────
  const [users, setUsers]               = useState<User[]>([]);
  const [allUsers, setAllUsers]         = useState<User[]>([]); // for manager dropdown
  const [loading, setLoading]           = useState(true);
  // أول تحميل فقط (لسه مفيش أي بيانات) يستحق Skeleton كامل
  const isInitialLoading = loading && users.length === 0;
  const [showModal, setShowModal]       = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [editingUser, setEditingUser]   = useState<User | null>(null);
  const [saving, setSaving]             = useState(false);
  const [savingPwd, setSavingPwd]       = useState(false);
  const [page, setPage]                 = useState(1);
  const [totalPages, setTotalPages]     = useState(1);
  const [totalCount, setTotalCount]     = useState(0);
  const [searchQuery, setSearchQuery]   = useState('');
  const [localSearch, setLocalSearch]   = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [roleFilter, setRoleFilter]     = useState<UserRole | 'all'>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [branches, setBranches]         = useState<Branch[]>([]);
  const [showPwd, setShowPwd]           = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [togglingId, setTogglingId]     = useState<string | null>(null);
  const [viewingUser, setViewingUser]   = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [deleting, setDeleting]         = useState(false);

  const canManage = user ? canManageUsers(user.role) : false;
  // الدرجات الوظيفية المسموح لهذا المستخدم إنشاؤها/إسنادها (نظام هرمي)
  // useMemo لأن getCreatableRoles بترجّع مصفوفة جديدة فى كل render، وكانت
  // بتخلّي openCreateModal (useCallback تحت) يتغيّر مع كل render بلا داعٍ.
  const allowedRoles = useMemo(
    () => (user ? getCreatableRoles(user.role) : []),
    [user],
  );
  // إعادة تعيين كلمة مرور مستخدم آخر: Super Admin فقط
  const canResetPassword = user ? canResetOtherUserPassword(user.role) : false;

  // ── forms ──────────────────────────────────────────────
  const {
    register, handleSubmit, reset, setValue,
    watch,
    formState: { errors },
  } = useForm<UserFormData>({ resolver: zodResolver(userSchema) });

  const {
    register: regPwd, handleSubmit: handlePwdSubmit, reset: resetPwd,
    formState: { errors: pwdErrors },
  } = useForm<PasswordFormData>({ resolver: zodResolver(passwordSchema) });

  // ── load ───────────────────────────────────────────────
  // مرجع حي لآخر قيمة بحث مُطبَّقة — للمقارنة داخل الـdebounce فقط.
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;

  const loadAllUsers = useCallback(async () => {
    setAllUsers(await fetchAllUsers());
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { users: pageUsers, totalPages: pages, totalCount: count } = await fetchUsersPage({
        page, searchQuery, statusFilter, roleFilter, branchId: branchFilter,
      });
      setUsers(pageUsers);
      setTotalPages(pages);
      setTotalCount(count);
    } catch (err) {
      console.error('Error loading users:', err);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, statusFilter, roleFilter, branchFilter]);

  // نفس شروط التحميل زي ما كانت: كل الفلاتر والصفحة بقت deps للـuseCallback
  // فوق، فأي تغيير فيها بيغيّر مرجع loadUsers ويعيد التحميل — سلوك متطابق.
  useEffect(() => {
    if (user && canManage) loadUsers();
  }, [user, canManage, loadUsers]);

  // فروع الشركة لإظهارها فى فلتر الفرع — تُحمّل مرة واحدة فقط
  useEffect(() => {
    if (user && canManage) fetchBranches().then(setBranches);
  }, [user, canManage]);

  useReconnectRefetch(
    () => { if (user && canManage) loadUsers(); },
    () => { if (user && canManage) loadAllUsers(); },
  );

  // تأخير بسيط (debounce) لتقليل عدد طلبات البحث أثناء الكتابة.
  // المؤقت يعتمد على `localSearch` فقط — إضافة `searchQuery` كانت هتعيد
  // تشغيله لحظة تطبيق البحث نفسه فيتولّد مؤقت زيادة بلا داعٍ.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQueryRef.current) {
        setSearchQuery(localSearch);
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch]);

  // load all users once (for manager dropdown)
  useEffect(() => {
    if (user && canManage) loadAllUsers();
  }, [user, canManage, loadAllUsers]);

  // ── open / close modals ────────────────────────────────
  const openEditModal = useCallback((u: User) => {
    if (!canManage) return;
    setEditingUser(u);
    reset({
      name:       u.name,
      email:      u.email,
      phone:      u.phone || '',
      role:       u.role,
      manager_id: u.manager_id || null,
      target:     u.target || 0,
      branch_id:  null,
    });
    setShowModal(true);
  }, [canManage, reset]);

  const openCreateModal = useCallback(() => {
    if (!canManage) return;
    setEditingUser(null);
    reset({ name: '', email: '', phone: '', role: allowedRoles[0] ?? 'agent', manager_id: null, target: 0, branch_id: null, manager_assignment_group_id: null });
    setShowModal(true);
  }, [canManage, reset, allowedRoles]);

  const closeModal = () => {
    setShowModal(false);
    setEditingUser(null);
    reset();
  };

  const openPwdModal = useCallback((u: User) => {
    if (!canManage || !canResetPassword) return;
    setEditingUser(u);
    resetPwd({ password: '', confirmPassword: '' });
    setShowPwd(false);
    setShowConfirmPwd(false);
    setShowPwdModal(true);
  }, [canManage, canResetPassword, resetPwd]);

  const closePwdModal = () => {
    setShowPwdModal(false);
    setEditingUser(null);
    resetPwd();
  };

  // ── submit: create / edit user ─────────────────────────
  const onSubmit = async (data: UserFormData) => {
    if (!user || !canManage) return;
    if (!editingUser && managerAssignments.length > 1 && !data.manager_assignment_group_id) {
      notify.error('اختر التكليف الإداري الذي سيتبعه المستخدم الجديد');
      return;
    }
    if (!editingUser && data.manager_assignment_group_id) {
      const selectedAssignment = managerAssignments.find((row) => row.assignment_group_id === data.manager_assignment_group_id);
      if (!selectedAssignment) {
        notify.error('التكليف الإداري المختار غير صالح، أعد اختيار المدير المباشر');
        return;
      }
      data.branch_id = selectedAssignment.branch_id;
    }
    setSaving(true);

    try {
      const { created } = await saveUser(data, editingUser);

      if (!created) {
        notify.success('تم تحديث بيانات المستخدم بنجاح');
      } else {
        notify.success(`تم إنشاء المستخدم بنجاح وإرسال بيانات الدخول إلى البريد: ${data.email}`);
        await loadAllUsers();
      }

      closeModal();
      loadUsers();
    } catch (err: unknown) {
      console.error('Error saving user:', err);
      notify.error(`حدث خطأ: ${friendlyError(err)}`);
    } finally {
      setSaving(false);
    }
  };

  // ── submit: change password ────────────────────────────
  const onPwdSubmit = async (data: PasswordFormData) => {
    if (!user || !canManage || !editingUser) return;
    setSavingPwd(true);

    try {
      await changeUserPassword(editingUser, data);
      notify.success(`تم تغيير كلمة مرور "${editingUser.name}" بنجاح`);
      closePwdModal();
    } catch (err: unknown) {
      console.error('Error changing password:', err);
      notify.error(`حدث خطأ: ${friendlyError(err)}`);
    } finally {
      setSavingPwd(false);
    }
  };

  // ── toggle active ──────────────────────────────────────
  const handleToggleActive = useCallback(async (u: User) => {
    if (!canManage) return;
    setTogglingId(u.id);
    try {
      await toggleUserActive(u);
      loadUsers();
    } catch (err) {
      console.error('Error toggling status:', err);
      notify.error('حدث خطأ أثناء تغيير الحالة');
    } finally {
      setTogglingId(null);
    }
  }, [canManage, loadUsers, notify]);

  // ── delete (soft delete) ───────────────────────────────
  const handleConfirmDelete = async () => {
    if (!canManage || !deletingUser) return;
    setDeleting(true);
    try {
      await softDeleteUser(deletingUser);
      setDeletingUser(null);
      await Promise.all([loadUsers(), loadAllUsers()]);
    } catch (err: unknown) {
      console.error('Error deleting user:', err);
      notify.error(`حدث خطأ أثناء حذف المستخدم: ${friendlyError(err, 'تعذر حذف المستخدم')}`);
    } finally {
      setDeleting(false);
    }
  };

  // ── filters ─────────────────────────────────────────────
  const hasFilters = searchQuery.trim() !== '' || statusFilter !== 'all' || roleFilter !== 'all' || branchFilter !== 'all';
  const clearFilters = useCallback(() => {
    setLocalSearch('');
    setSearchQuery('');
    setStatusFilter('all');
    setRoleFilter('all');
    setBranchFilter('all');
    setPage(1);
  }, []);

  // ── manager dropdown filtering ─────────────────────────
  const selectedRole = watch('role') as UserRole | undefined;
  const allowedManagers = getAllowedManagers(allUsers, selectedRole, editingUser?.id);

  // اختيار تكليف المدير المباشر بدقة: قد يكون له أكثر من تكليف في الفرع نفسه.
  const selectedManagerId = watch('manager_id') as string | null | undefined;
  const [managerBranches, setManagerBranches] = useState<UserBranchRoleRow[]>([]);
  const managerAssignments = managerBranches.filter((row) => {
    const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
    return row.valid_from_month <= currentMonth && (!row.valid_to_month || row.valid_to_month > currentMonth) && !!selectedRole && getRoleLevel(row.role) < getRoleLevel(selectedRole);
  });

  useEffect(() => {
    setValue('manager_assignment_group_id', null);
    setValue('branch_id', null);
    if (editingUser || !selectedManagerId) {
      setManagerBranches([]);
      return;
    }
    let cancelled = false;
    fetchUserBranchRolesForUser(selectedManagerId).then((rows) => {
      if (!cancelled) {
        const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
        const activeAssignments = rows.filter((row) => row.valid_from_month <= currentMonth && (!row.valid_to_month || row.valid_to_month > currentMonth) && !!selectedRole && getRoleLevel(row.role) < getRoleLevel(selectedRole));
        setManagerBranches(activeAssignments);
        if (activeAssignments.length === 1) {
          setValue('manager_assignment_group_id', activeAssignments[0].assignment_group_id);
          setValue('branch_id', activeAssignments[0].branch_id);
        }
      }
    }).catch((error) => {
      console.error('Error loading manager assignments:', error);
      if (!cancelled) setManagerBranches([]);
    });
    return () => { cancelled = true; };
  }, [editingUser, selectedManagerId, selectedRole, setValue]);

  // ── guard ──────────────────────────────────────────────
  if (!canManage) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <Shield className="w-16 h-16 text-secondary-300 mb-4" />
        <p className="text-secondary-500">ليس لديك صلاحية للوصول لهذه الصفحة</p>
      </div>
    );
  }

  // ── render ─────────────────────────────────────────────
  return (
    <div className="workspace-page workspace-page-users space-y-5 animate-fadeIn pb-4">

      {/* Header */}
      <PageHeader title="إدارة المستخدمين" subtitle="إدارة المستخدمين والهيكل الإداري" action={
        <button type="button" onClick={openCreateModal} className="btn btn-primary w-full sm:w-auto shadow-sm">
          <Plus aria-hidden="true" className="w-5 h-5" />
          <span>إضافة مستخدم</span>
        </button>
      } />

      {/* Filters */}
      <div className="card space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <SearchInput value={localSearch} onChange={setLocalSearch} placeholder="بحث بالاسم أو البريد الإلكتروني..." />

          {/* Segmented status filter */}
          <div className="flex items-center bg-secondary-100 rounded-lg p-1 shrink-0">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                aria-pressed={statusFilter === opt.value}
                onClick={() => { setStatusFilter(opt.value); setPage(1); }}
                className={clsx(
                  'flex-1 sm:flex-none px-3.5 py-2 rounded-md text-sm font-medium transition-all duration-200 whitespace-nowrap',
                  statusFilter === opt.value
                    ? 'bg-white text-primary-700 shadow-sm'
                    : 'text-secondary-500 hover:text-secondary-800'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {/* فلتر حسب الدرجة الوظيفية */}
          <FilterPicker label="الدرجة الوظيفية" value={roleFilter} onChange={value => { setRoleFilter(value as UserRole | 'all'); setPage(1); }} options={[{ value: 'all', label: 'كل الدرجات الوظيفية' }, ...ROLES.map(value => ({ value, label: ROLE_LABELS[value] }))]} />

          {/* فلتر حسب الفرع */}
          <FilterPicker label="الفرع" value={branchFilter} onChange={value => { setBranchFilter(value); setPage(1); }} options={[{ value: 'all', label: 'كل الفروع' }, ...branches.map(branch => ({ value: branch.id, label: branch.name }))]} />
        </div>

        {/* عدد النتائج — بنفس مكانه وشكله فى صفحات العملاء/الوثائق/التحصيل */}
        {!isInitialLoading && (
          <p className="text-xs text-secondary-500 flex items-center gap-2">
            <span>عدد النتائج: <span className="font-semibold text-secondary-700">{totalCount}</span></span>
            {loading && (
              <span className="inline-flex items-center gap-1 text-secondary-400">
                <span className="w-3 h-3 rounded-full border-2 border-secondary-300 border-t-primary-500 animate-spin" />
                <span>جارِ التحديث...</span>
              </span>
            )}
          </p>
        )}
      </div>

      {/* Users grid */}
      <UsersGrid
        users={users}
        isInitialLoading={isInitialLoading}
        page={page}
        totalPages={totalPages}
        setPage={setPage}
        togglingId={togglingId}
        hasFilters={hasFilters}
        onClearFilters={clearFilters}
        onAddUser={openCreateModal}
        onViewDetails={setViewingUser}
        onEdit={openEditModal}
        onChangePassword={openPwdModal}
        canResetPassword={canResetPassword}
        onToggleActive={handleToggleActive}
        onDelete={setDeletingUser}
      />

      {/* ══════════════════════════════════════════════════
          MODAL: Create / Edit User
      ══════════════════════════════════════════════════ */}
      {showModal && (
        <UserFormModal
          editingUser={editingUser}
          saving={saving}
          register={register}
          handleSubmit={handleSubmit}
          errors={errors}
          selectedRole={selectedRole}
          allowedManagers={allowedManagers}
          allowedRoles={allowedRoles}
          managerBranches={[]}
          managerAssignments={managerAssignments}
          onSubmit={onSubmit}
          onClose={closeModal}
        />
      )}

      {/* ══════════════════════════════════════════════════
          MODAL: Change Password
      ══════════════════════════════════════════════════ */}
      {showPwdModal && editingUser && (
        <PasswordModal
          editingUser={editingUser}
          savingPwd={savingPwd}
          showPwd={showPwd}
          showConfirmPwd={showConfirmPwd}
          setShowPwd={setShowPwd}
          setShowConfirmPwd={setShowConfirmPwd}
          register={regPwd}
          handleSubmit={handlePwdSubmit}
          errors={pwdErrors}
          onSubmit={onPwdSubmit}
          onClose={closePwdModal}
        />
      )}

      {/* ══════════════════════════════════════════════════
          MODAL: View Details
      ══════════════════════════════════════════════════ */}
      {viewingUser && (
        <UserDetailsModal
          user={viewingUser}
          onClose={() => setViewingUser(null)}
        />
      )}

      {/* ══════════════════════════════════════════════════
          MODAL: Delete User (Soft Delete)
      ══════════════════════════════════════════════════ */}
      {deletingUser && (
        <DeleteUserModal
          user={deletingUser}
          deleting={deleting}
          onConfirm={handleConfirmDelete}
          onClose={() => setDeletingUser(null)}
        />
      )}

    </div>
  );
}
