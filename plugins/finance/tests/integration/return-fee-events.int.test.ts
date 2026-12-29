import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { endedParcelsKit, RETURN_DAY } from './ended-parcels-kit';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';
import { heldOrdersKit, RETURNED } from './held-orders-kit';

const kit = financeKit(961);
const { sql, newId, makeCarrier } = kit;
const { order } = heldOrdersKit(kit, 961_000);
const { parcelOf, hearingReturn, hearReturn } = endedParcelsKit(kit);
let a: BusinessFixture;
let b: BusinessFixture;

beforeAll(async () => {
  ({ a, b } = await kit.actingAsOwners());
});

async function returned(fees: Parameters<typeof makeCarrier>[1] = { home: 350, desk: 250 }) {
  const carrier = await makeCarrier(a.businessId, fees);
  const id = await order(a, carrier, 2_000, RETURNED);
  return { carrier, id, parcel: await parcelOf(a, id, carrier) };
}
const feesOf = (carrier: string) =>
  sql(
    `SELECT kind, amount::int, "occurredAt", "codOrderId"::text, "parcelId"::text, "storeId"::text
       FROM carrier_charge_entry WHERE "carrierAccountId" = $1 ORDER BY id`,
    [carrier],
  );
const keysOf = (endId: string) => sql('SELECT 1 FROM finance_key WHERE key = $1', [`fee:${endId}`]);

describe('the fee of a parcel that came back, from its event', () => {
  it('is charged once for the account, order and store of the parcel, on the day of the return', async () => {
    const [{ carrier, parcel }, endId] = [await returned(), newId()];

    await hearReturn(a, parcel, endId);
    await hearReturn(a, parcel, endId);

    expect(await feesOf(carrier)).toEqual([
      { kind: 'return-fee', amount: 350, occurredAt: new Date(RETURN_DAY), ...parcel },
    ]);
  });

  it('is the fee for a desk when the order went to one', async () => {
    const { carrier, id, parcel } = await returned();
    await sql(`UPDATE cod_order SET "deliveryType" = 'stopdesk' WHERE id = $1`, [id]);

    await hearReturn(a, parcel, newId());

    expect(await feesOf(carrier)).toMatchObject([{ amount: 250 }]);
  });

  it("is a deleted account's own", async () => {
    const { carrier, parcel } = await returned({ home: 400, isDeleted: true });

    await hearReturn(a, parcel, newId());

    expect(await feesOf(carrier)).toMatchObject([{ amount: 400 }]);
  });

  it.each(['delivered', 'lost', 'in-transit'])('is none for a parcel that is %s', async (to) => {
    const { carrier, parcel } = await returned();

    await hearReturn(a, parcel, newId(), { to });

    expect(await feesOf(carrier)).toEqual([]);
  });

  it('is one when two workers hear of it at once', async () => {
    const [{ carrier, parcel }, endId] = [await returned(), newId()];
    const first = await heldTransaction(kit, a.businessId, hearingReturn(parcel, endId));
    const second = hearReturn(a, parcel, endId);
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect(await feesOf(carrier)).toHaveLength(1);
  });

  it.each([
    ['parcel', { parcelId: '9007199254740881' }],
    ['order', { codOrderId: '9007199254740881' }],
    ['store', { storeId: '9007199254740881' }],
  ])('fails, to be told again, for an unknown %s, and writes nothing', async (_case, change) => {
    const [{ carrier, parcel }, endId] = [await returned(), newId()];

    await expect(hearReturn(a, parcel, endId, change)).rejects.toMatchObject({
      code: 'finance.ended-parcel-not-found',
    });

    expect([await feesOf(carrier), await keysOf(endId)]).toEqual([[], []]);
  });

  it("fails for another business's parcel, and writes nothing in either", async () => {
    const [{ carrier, parcel }, endId] = [await returned(), newId()];

    await expect(hearReturn(b, parcel, endId)).rejects.toMatchObject({ code: 'finance.ended-parcel-not-found' });

    expect([await feesOf(carrier), await keysOf(endId)]).toEqual([[], []]);
  });
});
