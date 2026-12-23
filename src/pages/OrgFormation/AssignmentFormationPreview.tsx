import { useEffect, useState } from 'react';
import type { RosterUser } from '../OrgStructure';
import { buildOrgChart, type OrgChartNode } from './orgChartBuilder';
import { FormationPreviewModal } from './FormationPreviewModal';
import { fetchGeneralSupervisorAssignments } from '../MonthlyClosing/services/monthlyClosingService';

interface Props {
  rootId: string; branchId: string | null;
  roster: Map<string, RosterUser>; childrenMap: Map<string, string[]>;
  branchName: string; asOfDate: string; onClose: () => void;
}

async function buildAssignmentChart(rootId: string, branchId: string | null, date: string,
  roster: Map<string, RosterUser>, childrenMap: Map<string, string[]>): Promise<OrgChartNode[]> {
  const heads = buildOrgChart(rootId, roster, childrenMap);
  if (!branchId) return heads;
  const month = date.slice(0, 7) + '-01';
  const owners = [...roster.values()].filter(u => u.role === 'general_supervisor');
  const assignments = new Map(await Promise.all(owners.map(async owner =>
    [owner.id, await fetchGeneralSupervisorAssignments(owner.id, branchId, month)] as const
  )));
  const expand = (node: OrgChartNode): OrgChartNode[] => {
    const groups = assignments.get(node.id);
    if (!groups || groups.length < 2) return [{ ...node, children: node.children.flatMap(expand) }];
    return groups.map((group, index) => {
      const scopedRoster = new Map<string, RosterUser>();
      const scopedChildren = new Map<string, string[]>();
      for (const row of group.rows) {
        const person = roster.get(row.user_id);
        if (person) scopedRoster.set(person.id, { ...person, role: row.role, manager_id: row.manager_id });
      }
      const owner = roster.get(node.id);
      if (owner) scopedRoster.set(owner.id, { ...owner, role: 'general_supervisor' });
      for (const person of scopedRoster.values()) {
        if (person.id === node.id || !person.manager_id || !scopedRoster.has(person.manager_id)) continue;
        const siblings = scopedChildren.get(person.manager_id) || [];
        siblings.push(person.id);
        scopedChildren.set(person.manager_id, siblings);
      }
      const tree = buildOrgChart(node.id, scopedRoster, scopedChildren)[0];
      const label = index === 0 ? 'المراقبة العامة الأولى' : index === 1 ? 'المراقبة العامة الثانية' : 'المراقبة العامة ' + (index + 1);
      const unique = (n: OrgChartNode): OrgChartNode => ({
        ...n, id: group.id + ':' + n.id, children: n.children.map(unique)
      });
      return unique({ ...(tree || node), roleLabel: label });
    });
  };
  return heads.flatMap(expand);
}

export function AssignmentFormationPreview({ rootId, branchId, roster, childrenMap, branchName, asOfDate, onClose }: Props) {
  const [heads, setHeads] = useState<OrgChartNode[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setHeads(null); setError(false);
    buildAssignmentChart(rootId, branchId, asOfDate, roster, childrenMap)
      .then(result => { if (!cancelled) setHeads(result); })
      .catch(err => { console.error('Formation assignment load failed', err); if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [rootId, branchId, roster, childrenMap, asOfDate]);
  if (error || !heads) return (
    <div className="modal-overlay"><div className="modal-content p-5" dir="rtl">
      <p>{error ? 'تعذر تحميل تقسيم المراقبات العامة. أعد المحاولة قبل الطباعة.' : 'جاري تجهيز التشكيل...'}</p>
      <button className="btn btn-secondary mt-3" onClick={onClose}>إغلاق</button>
    </div></div>
  );
  return <FormationPreviewModal heads={heads} branchName={branchName} asOfDate={asOfDate} onClose={onClose} />;
}
