// @vitest-environment node
import { expect, it } from 'vitest';
import {
  createAssignmentGroupScopeKey,
  createAssignmentScope,
  filterByAssignmentGroup,
  hasEmptyAssignmentScope,
} from '../src/pages/Reports/services/assignmentScope';

it('keeps an explicitly empty assignment scope separate from an unfiltered owner scope', () => {
  const empty = createAssignmentScope(['user-1'], []);
  const owner = createAssignmentScope(['user-1'], undefined);

  expect(empty.column).toBe('assignment_group_id');
  expect(empty.ids).toEqual([]);
  expect(empty.cacheKey).not.toBe(owner.cacheKey);
  expect(hasEmptyAssignmentScope([])).toBe(true);
  expect(hasEmptyAssignmentScope(undefined)).toBe(false);
  expect(createAssignmentGroupScopeKey([])).not.toBe(createAssignmentGroupScopeKey(undefined));
});

it('returns no report rows when the selected assignment has no active subtree', () => {
  const rows = [
    { id: 'a', assignment_group_id: 'group-a' },
    { id: 'b', assignment_group_id: 'group-b' },
  ];

  expect(filterByAssignmentGroup(rows, [], row => row.assignment_group_id)).toEqual([]);
  expect(filterByAssignmentGroup(rows, undefined, row => row.assignment_group_id)).toEqual(rows);
  expect(filterByAssignmentGroup(rows, ['group-b'], row => row.assignment_group_id)).toEqual([rows[1]]);
});
