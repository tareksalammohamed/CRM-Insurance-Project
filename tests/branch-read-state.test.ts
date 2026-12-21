import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ read: vi.fn(), fresh: vi.fn() }));
vi.mock('../src/lib/supabase', () => ({ supabase: {} }));
vi.mock('../src/lib/dataAccessLayer', () => ({ dalRead: mocks.read, freshDalRead: mocks.fresh }));
import { fetchUserSubtreeIdsBranchAware, fetchUserSubtreeReadBranchAware } from '../src/lib/branchHierarchy';
beforeEach(() => vi.resetAllMocks());
it('uses a fresh branch hierarchy read while preserving the legacy array API', async () => {
  const cached = { data: ['leader', 'agent'], status: 'offline-cache', cachedAt: 100, isStale: true };
  mocks.fresh.mockResolvedValue(cached);
  expect(await fetchUserSubtreeIdsBranchAware('test', 'leader', 'branch')).toEqual(cached.data);
  expect(await fetchUserSubtreeReadBranchAware('test', 'leader', 'branch')).toBe(cached);
  expect(mocks.fresh.mock.calls[0][0]).toBe('test:subtree:leader:branch:current');
  expect(mocks.read).not.toHaveBeenCalled();
});
it('preserves the verified read path used by existing financial reports', async () => {
  mocks.fresh.mockRejectedValue(new Error('unverified'));
  await expect(fetchUserSubtreeIdsBranchAware('closing', 'leader', 'branch', true)).rejects.toThrow('unverified');
  expect(mocks.read).not.toHaveBeenCalled();
});
