// طبقة الوصول لبيانات شاشة إدارة الفروع (Super Admin / Development Manager
// بس، محمية أصلاً بصلاحيات RLS على مستوى قاعدة البيانات — راجع migration
// 052_create_branches_tables). كل قراءة هنا لازم تعدّي على dalRead بدل
// استدعاء supabase.from() مباشر، بنفس النمط المتبع فى باقي خدمات المشروع
// (مثال: features/subscriptions/services/adminService.ts).
//
// هذه الخدمة مرحلة أولى فقط: بتكتب/تقرأ من branches و user_branch_roles
// بدون أي تأثير على users أو أي حاسبة/تقرير موجود.
import { supabase } from '../../../lib/supabase';
import { dalRead } from '../../../lib/dataAccessLayer';
import type { Branch, UserBranchRoleRow, UserLookupRow } from '../types';
import type { UserRole } from '../../../lib/supabase';

export async function fetchBranches(): Promise<Branch[]> {
  const result = await dalRead(
    'branchesAdmin:branches',
    async () => {
      const { data, error } = await supabase
        .from('branches')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as Branch[];
    },
    { emptyValue: [] as Branch[] },
  );
  return result.data;
}

export async function fetchUserBranchRoles(): Promise<UserBranchRoleRow[]> {
  const result = await dalRead(
    'branchesAdmin:userBranchRoles',
    async () => {
      const { data, error } = await supabase
        .from('user_branch_roles')
        .select(
          '*, user:user_id(id, name, role), manager:manager_id(id, name), branch:branch_id(id, name, is_headquarters)'
        )
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as unknown as UserBranchRoleRow[];
    },
    { emptyValue: [] as UserBranchRoleRow[] },
  );
  return result.data;
}

export async function fetchUsersLookup(): Promise<UserLookupRow[]> {
  const result = await dalRead(
    'branchesAdmin:usersLookup',
    async () => {
      const { data, error } = await supabase
        .from('users')
        .select('id, name, role')
        .order('name', { ascending: true });
      if (error) throw error;
      return (data || []) as UserLookupRow[];
    },
    { emptyValue: [] as UserLookupRow[] },
  );
  return result.data;
}

export async function createBranch(name: string): Promise<void> {
  const { error } = await supabase.from('branches').insert({ name: name.trim() });
  if (error) throw error;
}

export async function setBranchActive(branchId: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('branches')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', branchId);
  if (error) throw error;
}

export async function deleteBranch(branchId: string): Promise<void> {
  // شرط الحذف: لا يُسمح بحذف الفرع إذا كان عليه أي تعيين مستخدم،
  // سواء كان المستخدم نشطًا أو معطّلًا.
  const { count, error: rolesError } = await supabase
    .from('user_branch_roles')
    .select('id', { count: 'exact', head: true })
    .eq('branch_id', branchId);
  if (rolesError) throw rolesError;
  if ((count || 0) > 0) {
    throw new Error('لا يمكن حذف الفرع لأنه مرتبط بمستخدمين. أزل تعيينات المستخدمين أولًا.');
  }

  const { error } = await supabase.from('branches').delete().eq('id', branchId);
  if (error) throw error;
}

export interface AddUserBranchRoleInput {
  userId: string;
  branchId: string;
  role: UserRole;
  managerId: string | null;
  managerAssignmentGroupId?: string | null;
  assignmentName?: string | null;
  target?: number;
  validFromMonth?: string;
  isPrimary?: boolean;
}

export async function addUserBranchRole(input: AddUserBranchRoleInput): Promise<void> {
  const { error } = await supabase.from('user_branch_roles').insert({
    user_id: input.userId,
    branch_id: input.branchId,
    role: input.role,
    manager_id: input.managerId,
    manager_assignment_group_id: input.managerAssignmentGroupId ?? null,
    assignment_name: input.assignmentName?.trim() || null,
    target: Math.max(0, Number(input.target) || 0),
    valid_from_month: input.validFromMonth || new Date().toISOString().slice(0, 10),
    is_primary: input.isPrimary ?? false,
  });
  if (error) throw error;
  if (input.isPrimary) {
    const { error: targetError } = await supabase.from('users').update({ target: Math.max(0, Number(input.target) || 0) }).eq('id', input.userId);
    if (targetError) throw targetError;
  }
}

export async function fetchUserBranchRolesForUser(userId: string): Promise<UserBranchRoleRow[]> {
  const result = await dalRead(
    `branchesAdmin:userBranchRoles:byUser:${userId}:${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    async () => {
      const { data, error } = await supabase
        .from('user_branch_roles')
        .select(
          '*, user:user_id(id, name, role), manager:manager_id(id, name), branch:branch_id(id, name, is_headquarters)'
        )
        .eq('user_id', userId)
        .order('valid_from_month', { ascending: false })
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as unknown as UserBranchRoleRow[];
    },
    { emptyValue: [] as UserBranchRoleRow[] },
  );
  return result.data;
}

export interface UpdateUserBranchRoleInput {
  role?: UserRole;
  managerId?: string | null;
  managerAssignmentGroupId?: string | null;
  assignmentName?: string | null;
  target?: number;
  validFromMonth?: string;
  isPrimary?: boolean;
}

export async function updateUserBranchRole(id: string, input: UpdateUserBranchRoleInput): Promise<void> {
  if (input.role === undefined || input.target === undefined) throw new Error('بيانات تعديل التكليف غير مكتملة');
  const { data, error } = await supabase.from('user_branch_roles')
    .select('assignment_group_id, manager_id, manager_assignment_group_id, valid_from_month, valid_to_month')
    .eq('id', id).single();
  if (error) throw error;

  let assignmentId = id;
  const d = new Date();
  const currentMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  const isFutureAssignment = data.valid_from_month > currentMonth;
  if (!isFutureAssignment && input.managerId !== undefined
    && (input.managerId !== data.manager_id || (input.managerAssignmentGroupId ?? null) !== data.manager_assignment_group_id)) {
    const effectiveMonth = new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)).toISOString().slice(0, 10);
    const { data: transferredId, error: transferError } = await supabase.rpc('transfer_user_assignment_to_group', {
      p_assignment_group_id: data.assignment_group_id,
      p_new_manager_id: input.managerId,
      p_new_manager_assignment_group_id: input.managerAssignmentGroupId ?? null,
      p_effective_month: effectiveMonth,
    });
    if (transferError) throw transferError;
    assignmentId = String(transferredId);
  }

  const { error: updateError } = await supabase.rpc('update_user_assignment', {
    p_assignment_id: assignmentId, p_role: input.role, p_manager_id: input.managerId ?? null,
    p_manager_assignment_group_id: input.managerAssignmentGroupId ?? null,
    p_assignment_name: input.assignmentName ?? null,
    p_target: Math.max(0, Number(input.target) || 0),
  });
  if (updateError) throw updateError;
}

export async function endUserBranchRole(id: string, effectiveMonth: string): Promise<void> {
  const { error } = await supabase.rpc('end_user_assignment', {
    p_assignment_id: id, p_effective_month: effectiveMonth,
  });
  if (error) throw error;
}

// Kept as a defensive compatibility export: assignment history is never hard-deleted.
export async function deleteUserBranchRole(_id: string): Promise<void> {
  throw new Error('الحذف النهائي للتكليفات متوقف للحفاظ على السجل التاريخي. استخدم إنهاء التكليف.');
}
