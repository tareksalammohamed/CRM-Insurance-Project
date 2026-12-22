import { createContext, useContext, useCallback, useEffect, useMemo, useState, ReactNode } from 'react';
import { useAuth } from '../hooks/useAuth';
import { fetchMyBranches, type MyBranchMembership } from './myBranches';
import { filterVisibleMemberships } from './branchVisibility';
import { getRoleLevel, type UserRole } from './supabase';

function isCrossBranchByNature(role: UserRole | null): boolean {
  if (!role) return false;
  // مدير التطوير والمراقب العام يحددان الفرع أولًا من محدد الفروع
  // أعلى التطبيق، ثم تُحمّل بيانات التقفيل داخل هذا الفرع فقط.
  if (role === 'development_manager' || role === 'general_supervisor') return false;
  // الحفاظ على سلوك كل الأدوار العليا الأخرى كما كان قبل التعديل.
  return getRoleLevel(role) <= 3;
}

function sessionKey(userId: string): string {
  return `crm:current-assignment:${userId}`;
}

interface BranchContextValue {
  branches: MyBranchMembership[];
  hasMultipleBranches: boolean;
  loading: boolean;
  /** Kept for backward compatibility; derived from the active assignment. */
  currentBranchId: string | null;
  /** Stable row id of the active dated assignment version. */
  currentAssignmentId: string | null;
  /** Legacy branch setter; selects the first assignment in that branch. */
  setCurrentBranchId: (branchId: string) => void;
  /** Selects one exact position, including two positions in one branch. */
  setCurrentAssignmentId: (assignmentId: string) => void;
}

const BranchContext = createContext<BranchContextValue | undefined>(undefined);

export function BranchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [branches, setBranches] = useState<MyBranchMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentBranchId, setCurrentBranchIdState] = useState<string | null>(null);
  const [currentAssignmentId, setCurrentAssignmentIdState] = useState<string | null>(null);

  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;

  useEffect(() => {
    if (!userId) {
      setBranches([]);
      setCurrentBranchIdState(null);
      setCurrentAssignmentIdState(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchMyBranches(userId).then((allRoles) => {
      if (cancelled) return;
      const roles = filterVisibleMemberships(allRoles, userRole ?? undefined);
      setBranches(roles);

      if (isCrossBranchByNature(userRole)) {
        // Preserve the existing cross-branch reporting behaviour for the
        // top-level roles, while still retaining a concrete position when one
        // exists for UI labels and future assignment-aware RPCs.
        setCurrentAssignmentIdState(roles[0]?.assignmentId ?? null);
        setCurrentBranchIdState(null);
        setLoading(false);
        return;
      }

      let saved: string | null = null;
      try {
        saved = sessionStorage.getItem(sessionKey(userId));
      } catch {
        // State still works when sessionStorage is unavailable.
      }

      const selected = roles.find((r) => r.assignmentId === saved)
        ?? roles.find((r) => r.isPrimary)
        ?? roles[0];

      setCurrentAssignmentIdState(selected?.assignmentId ?? null);
      setCurrentBranchIdState(selected?.branchId ?? null);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userId, userRole]);

  const setCurrentAssignmentId = useCallback((assignmentId: string) => {
    const selected = branches.find((r) => r.assignmentId === assignmentId);
    if (!selected) return;
    setCurrentAssignmentIdState(selected.assignmentId);
    setCurrentBranchIdState(selected.branchId);
    if (userId) {
      try {
        sessionStorage.setItem(sessionKey(userId), selected.assignmentId);
      } catch {
        // Ignore storage failures; the in-memory selection remains valid.
      }
    }
  }, [branches, userId]);

  const setCurrentBranchId = useCallback((branchId: string) => {
    const selected = branches.find((r) => r.branchId === branchId);
    if (selected) setCurrentAssignmentId(selected.assignmentId);
  }, [branches, setCurrentAssignmentId]);

  const value = useMemo<BranchContextValue>(
    () => ({
      branches,
      hasMultipleBranches: new Set(branches.map((b) => b.branchId)).size > 1,
      loading,
      currentBranchId,
      currentAssignmentId,
      setCurrentBranchId,
      setCurrentAssignmentId,
    }),
    [branches, loading, currentBranchId, currentAssignmentId, setCurrentBranchId, setCurrentAssignmentId],
  );

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranchContext(): BranchContextValue {
  const ctx = useContext(BranchContext);
  if (ctx === undefined) {
    throw new Error('useBranchContext must be used within a BranchProvider');
  }
  return ctx;
}
