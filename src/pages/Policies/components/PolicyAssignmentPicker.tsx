import { useEffect, useState } from 'react';
import type { UseFormSetValue } from 'react-hook-form';
import type { PolicyFormData } from '../types';
import { fetchPolicyAssignmentOptions, type PolicyAssignmentOption } from '../services/policiesService';

export function PolicyAssignmentPicker({ ownerId, setValue }: {
  ownerId: string; setValue: UseFormSetValue<PolicyFormData>;
}) {
  const [options, setOptions] = useState<PolicyAssignmentOption[]>([]);
  const [value, setLocalValue] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setOptions([]); setLocalValue(''); setError(''); setLoading(true);
    setValue('assignment_group_id', undefined);
    fetchPolicyAssignmentOptions(ownerId).then(rows => {
      if (!active) return;
      setOptions(rows);
      if (rows.length === 1) {
        setLocalValue(rows[0].assignment_group_id);
        setValue('assignment_group_id', rows[0].assignment_group_id);
      }
    }).catch(() => {
      if (active) setError('تعذر تحميل الإدارات. تحقق من الاتصال وأعد فتح النموذج.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ownerId, setValue]);
  if (loading || error) return <div><p className={error ? "input-error" : "input-hint"} role="status">{error || "جارٍ تحميل الإدارات..."}</p><select aria-label="الإدارة" className="input-field" required value="" onChange={() => {}}><option value="">انتظر تحميل الإدارات</option></select></div>;
  if (options.length <= 1) return null;
  return <div className="form-group">
    <label className="input-label" htmlFor="pf-assignment">الإدارة التابعة لها الوثيقة *</label>
    <select id="pf-assignment" className="input-field" required value={value}
      onChange={e => { setLocalValue(e.target.value); setValue('assignment_group_id', e.target.value || undefined, { shouldDirty: true }); }}>
      <option value="">اختر الإدارة قبل الإصدار</option>
      {options.map((o, i) => <option key={o.assignment_group_id} value={o.assignment_group_id}>
        {o.assignment_name} — {i + 1}
      </option>)}
    </select>
  </div>;
}
