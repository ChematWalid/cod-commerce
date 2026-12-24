import { describe, expect, it } from 'vitest';
import { shownParcelOf } from '../../domain/parcel';

const failed = { id: '3', state: 'failed' } as const;
const live = { id: '2', state: 'dispatched' } as const;

describe('shownParcelOf', () => {
  it('shows the live parcel although a newer one failed', () => {
    expect(shownParcelOf([failed, live])).toBe(live);
  });

  it('shows the newest when none is live, and none when there is none', () => {
    expect([shownParcelOf([failed, { id: '1', state: 'failed' } as const]), shownParcelOf<typeof failed>([])]).toEqual([
      failed,
      undefined,
    ]);
  });
});
