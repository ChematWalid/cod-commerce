import { afterEach, expect } from 'vitest';
import type { CreateScript } from '../fixtures/dispatching-carrier';
import { type ConfirmedOrder, type dispatchKit, fakes } from './dispatch-kit';

/** Planted parcels whose carrier follows a script, for the tests of one job. */
export function parcelsOf(kit: ReturnType<typeof dispatchKit>) {
  afterEach(() => {
    for (const fake of Object.values(fakes)) fake.script.length = 0;
  });

  /** A confirmed order's parcel at a new account of `kind`, whose next creates follow `script`. */
  const aParcel = async (kind: keyof typeof fakes, ...script: CreateScript[]) => {
    const order = await kit.confirmed();
    const accountId = await kit.account(kind);
    const parcelId = await kit.parcel(order, accountId);
    fakes[kind].script.push(...script);
    const { reference } = (await kit.rowOf(parcelId)) as { reference: string };
    /** What the carrier was asked, and has, under this parcel's reference. */
    const atCarrier = () => ({
      creates: fakes[kind].creates.filter((input) => input.reference === reference).length,
      parcels: fakes[kind].parcels.filter(({ input }) => input.reference === reference).length,
    });
    return { order, accountId, parcelId, atCarrier };
  };

  /** The order is back as it was before the dispatch, and can be dispatched again. */
  const expectReleased = async (order: ConfirmedOrder): Promise<void> => {
    expect(await kit.orderRowOf(order)).toMatchObject({
      status: 'Confirmed',
      trackingNumber: null,
      dispatchedAt: null,
    });
    expect((await kit.fulfilmentsOf(order)).every(({ state }) => state === 'Cancelled')).toBe(true);
    const units = (await kit.movementsOf(order)).reduce(
      (sum, { type, quantity }) => sum + (type === 'ALLOCATION' ? quantity : type === 'SALE' ? quantity : 0),
      0,
    );
    expect(units).toBe(1);
    expect(await kit.eventsOf(order)).toEqual([]);
  };

  const expectInDoubt = async (order: ConfirmedOrder): Promise<void> => {
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', trackingNumber: null });
    expect((await kit.fulfilmentsOf(order)).filter(({ state }) => state !== 'Cancelled')).toMatchObject([
      { state: 'Pending' },
    ]);
    const sold = (await kit.movementsOf(order)).filter(({ type }) => type === 'SALE' || type === 'CANCELLATION');
    expect(sold.reduce((sum, { quantity }) => sum + quantity, 0)).toBe(-1);
    expect(await kit.eventsOf(order)).toEqual([]);
  };

  return { aParcel, expectReleased, expectInDoubt };
}
