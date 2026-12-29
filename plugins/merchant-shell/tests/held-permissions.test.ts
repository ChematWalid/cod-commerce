import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { heldPermissionsOf } from '../dashboard/model/held-permissions';

const answerOf = (...permissions: string[]) => ({ effectivePermissions: { permissions } });

describe('what the member holds on the open store', () => {
  it('is nothing until the server answers for this store', () => {
    const kept = { data: answerOf('inventory.stock.view'), isPlaceholderData: true };

    expect([...heldPermissionsOf({ data: undefined, isPlaceholderData: false })]).toEqual([]);
    expect([...heldPermissionsOf(kept)]).toEqual([]);
  });

  it('stays what the server last said for this store when asking again fails', async () => {
    const ask = vi
      .fn<() => Promise<ReturnType<typeof answerOf>>>()
      .mockResolvedValueOnce(answerOf('inventory.stock.add'))
      .mockRejectedValue(new Error('offline'));
    const observer = new QueryObserver(new QueryClient(), {
      queryKey: ['shell', 'effective-permissions', '5'],
      queryFn: ask,
      retry: false,
    });

    await observer.refetch();
    const failed = await observer.refetch();

    expect(failed.isError).toBe(true);
    expect([...heldPermissionsOf(failed)]).toEqual(['inventory.stock.add']);
  });

  it('is what the server answers next, a key taken away included', () => {
    expect([...heldPermissionsOf({ data: answerOf(), isPlaceholderData: false })]).toEqual([]);
  });
});
