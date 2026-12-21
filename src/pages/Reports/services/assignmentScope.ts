export function createAssignmentScope(userIds: string[], assignmentGroupIds?: string[]) {
  return assignmentGroupIds === undefined
    ? { column: 'owner_id' as const, ids: userIds, cacheKey: `owners:${userIds.slice().sort().join(',')}` }
    : { column: 'assignment_group_id' as const, ids: assignmentGroupIds, cacheKey: `assignments:${assignmentGroupIds.slice().sort().join(',')}` };
}

export function createAssignmentGroupScopeKey(assignmentGroupIds?: string[]): string {
  return assignmentGroupIds === undefined
    ? 'all'
    : `assignments:${assignmentGroupIds.slice().sort().join(',')}`;
}

export function filterByAssignmentGroup<T>(
  rows: T[],
  assignmentGroupIds: string[] | undefined,
  getAssignmentGroupId: (row: T) => string | null | undefined,
): T[] {
  return assignmentGroupIds === undefined
    ? rows
    : rows.filter((row) => {
        const id = getAssignmentGroupId(row);
        return id !== null && id !== undefined && assignmentGroupIds.includes(id);
      });
}


export function hasEmptyAssignmentScope(assignmentGroupIds?: string[]): boolean {
  return assignmentGroupIds !== undefined && assignmentGroupIds.length === 0;
}
