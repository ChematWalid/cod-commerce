import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { FinanceSettingsService } from '../../application/finance-settings.service';
import type { ReturnedParcel } from '../../domain/charges/charge';
import { chargeWorld } from '../fakes/charge-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const { scope } = CALLER;

function fees() {
  const world = chargeWorld();
  let ends = 0;
  const returned = (carrierAccountId: string, change: Partial<ReturnedParcel> = {}): ReturnedParcel => ({
    endId: String((ends += 1)),
    parcelId: '71',
    codOrderId: '900',
    storeId: '5',
    carrierAccountId,
    deliveryType: 'home',
    returnedAt: new Date('2026-12-20T10:00:00Z'),
    ...change,
  });
  const post = (parcel: ReturnedParcel) => new PostReturnFeeService(world.ports).post(scope, parcel);
  return { ...world, returned, post };
}

describe('the fee of a returned parcel', () => {
  it.each([
    ['home', 350],
    ['desk', 250],
  ] as const)(
    "is the account's for a %s parcel, on the day it came back, and moves no wallet",
    async (type, amount) => {
      const { addCarrier, returned, post, entries, wallets } = fees();
      const carrier = addCarrier({ home: 350, desk: 250 });

      await post(returned(carrier, { deliveryType: type }));

      expect(entries).toMatchObject([
        {
          ...{ carrierAccountId: carrier, kind: 'return-fee', amount, occurredAt: new Date('2026-12-20T10:00:00Z') },
          ...{ storeId: '5', codOrderId: '900', parcelId: '71', actorId: null },
        },
      ]);
      expect(wallets.entries).toEqual([]);
    },
  );

  it('is the default of the business when the account names none', async () => {
    const { addCarrier, returned, post, entries, ports } = fees();
    const carrier = addCarrier();

    await post(returned(carrier));
    await new FinanceSettingsService(ports).change(CALLER, { returnFee: 180 }, newRequest());
    await post(returned(carrier));

    expect(entries.map(({ amount }) => amount)).toEqual([200, 180]);
  });

  it('is not written when the account charges nothing, not even after it starts to', async () => {
    const { addCarrier, returned, post, entries } = fees();
    const parcel = returned(addCarrier({ home: 0 }));

    await post(parcel);
    await post({ ...parcel, carrierAccountId: addCarrier({ home: 350 }) });

    expect(entries).toEqual([]);
  });

  it('is one for each end, and two for two parcels of one order', async () => {
    const { addCarrier, returned, post, entries } = fees();
    const carrier = addCarrier({ home: 350 });
    const [first, second] = [returned(carrier), returned(carrier, { parcelId: '72' })];

    for (const parcel of [first, first, second]) await post(parcel);

    expect(entries.map(({ parcelId }) => parcelId)).toEqual(['71', '72']);
  });

  it("is refused for an account the business doesn't have, instead of taking the default", async () => {
    const { returned, post, entries } = fees();

    await expect(post(returned('1'))).rejects.toMatchObject({ code: C.CARRIER_NOT_FOUND });
    expect(entries).toEqual([]);
  });
});

describe('the default return fee', () => {
  it('is told once in the activity log for the same request sent twice', async () => {
    const { ports, wallets } = chargeWorld();
    const service = new FinanceSettingsService(ports);
    const request = newRequest();

    for (let sent = 0; sent < 2; sent += 1) await service.change(CALLER, { returnFee: 0 }, request);

    expect(await service.view(scope)).toEqual({ returnFee: 0 });
    expect(wallets.activity).toEqual([['return-fee-changed', '900']]);
  });
});
