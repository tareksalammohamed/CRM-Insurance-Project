import { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { useBranchContext } from '../lib/branchContext';
import { ROLE_LABELS } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';

// The legacy component name remains for compatibility, but it now selects an
// exact organisational position rather than only a branch.
export function BranchSelector() {
  const { user } = useAuth();
  const {
    branches, hasMultipleBranches, currentAssignmentId, currentBranchId,
    setCurrentAssignmentId, setCurrentBranchId,
  } = useBranchContext();
  const isBranchScopedTopRole = user?.role === 'development_manager' || user?.role === 'general_supervisor';
  const uniqueBranches = Array.from(
    new Map(branches.map((membership) => [membership.branchId, membership])).values(),
  );
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  if (!hasMultipleBranches) return null;

  const current = isBranchScopedTopRole
    ? uniqueBranches.find((b) => b.branchId === currentBranchId)
    : branches.find((b) => b.assignmentId === currentAssignmentId);
  const options = isBranchScopedTopRole ? uniqueBranches : branches;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-1.5 rounded-xl border border-secondary-200 bg-white px-2.5 md:px-3 transition-colors hover:bg-secondary-50"
        aria-label={isBranchScopedTopRole ? 'اختيار الفرع' : 'اختيار الوضع الوظيفي'}
      >
        <Building2 className="w-[18px] h-[18px] text-primary-600 flex-shrink-0" />
        <span className="hidden md:inline text-[13px] font-bold text-secondary-800 truncate max-w-[10rem]">
          {isBranchScopedTopRole
            ? (current?.branchName || 'اختر الفرع')
            : (current?.assignmentName || current?.branchName || 'اختر الوضع الوظيفي')}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-secondary-400 flex-shrink-0" />
      </button>

      {open && createPortal(
        <div ref={menuRef} dir="rtl" className="fixed z-[1000] top-20 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-80 max-h-[65vh] overflow-y-auto rounded-xl border border-secondary-200 bg-white shadow-xl p-2">
          <div className="px-3.5 py-2 mb-1 border-b border-secondary-200">
            <span className="text-[11px] font-bold text-secondary-500">
              {isBranchScopedTopRole ? 'الفرع الحالي' : 'الوضع الوظيفي الحالي'}
            </span>
          </div>
          {options.map((b) => (
            <button
              key={isBranchScopedTopRole ? b.branchId : b.assignmentId}
              onClick={() => {
                if (isBranchScopedTopRole) setCurrentBranchId(b.branchId);
                else setCurrentAssignmentId(b.assignmentId);
                setOpen(false);
              }}
              className="dropdown-item flex items-center justify-between gap-2"
            >
              <span className="flex flex-col items-start min-w-0 text-right">
                <span className="text-[13px] font-bold text-secondary-900 truncate">
                  {isBranchScopedTopRole ? b.branchName : (b.assignmentName || b.branchName)}
                </span>
                {!isBranchScopedTopRole && (
                  <span className="text-[11px] font-semibold text-secondary-500">
                    {b.branchName} · {ROLE_LABELS[b.role]}
                  </span>
                )}
              </span>
              {(isBranchScopedTopRole ? b.branchId === currentBranchId : b.assignmentId === currentAssignmentId)
                && <Check className="w-4 h-4 text-primary-600 flex-shrink-0" />}
            </button>
          ))}
        </div>, document.body
      )}
    </div>
  );
}
