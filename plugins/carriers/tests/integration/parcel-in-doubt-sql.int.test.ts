import { CARRIER_ROUTES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ParcelRecord } from '../../domain/parcel';
import { holdingUnitsOf, inDoubtOf, notAdoptedOf } from '../../domain/unanswered';
import { DispatchScan } from '../../infrastructure/dispatch.scan';
import { parcelInDoubtSql, parcelNotAdoptedSql, parcelUnsettledSql } from '../../infrastructure/parcel-in-doubt.sql';
import { ParcelRepository } from '../../infrastructure/parcel.repository';
import { pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite } from './dispatch-kit';

const suite = dispatchSuite(932);
const kit = dispatchKit(suite);

const ARCHIVE_STORE = 'mutation ($id: String!) { archiveStore(id: $id) { id status } }';
const UNKNOWN = `state = 'failed', "callStartedAt" = now()`;
const CASES: Readonly<Record<string, readonly string[]>> = {
  'nobody knows': [UNKNOWN],
  'no call was started': [`state = 'failed'`],
  'it is on its way': [`"callStartedAt" = now()`],
  'it has a number': [`${UNKNOWN}, "trackingNumber" = 'T-1'`],
  'it was found': [`${UNKNOWN}, "foundNumber" = 'T-1'`],
  'it was never sent': [`${UNKNOWN}, "neverSentAt" = now(), "neverSentBy" = 'member'`],
  'it was found after "never sent"': [
    `${UNKNOWN}, "foundNumber" = 'T-1', "neverSentAt" = now(), "neverSentBy" = 'member'`,
  ],
  'it was dealt with by hand': [`${UNKNOWN}, "foundNumber" = 'T-1', "handledAt" = now()`],
  'a later parcel has its reference': [UNKNOWN, `state = 'failed'`],
  'a later parcel has another reference': [UNKNOWN, `state = 'failed', reference = reference || '-2'`],
};

describe(
  'the SQL of a parcel in doubt and its twin for rows already read (D6144)',
  { timeout: TEST_TIMEOUT_MS },
  () => {
    it.each(Object.entries(CASES))('agree when %s', async (_name, changes) => {
      const order = await kit.confirmed();
      const accountId = await kit.account('finds');
      for (const change of changes) {
        const id = await kit.parcel(order, accountId);
        await kit.api().sql(`UPDATE parcel SET ${change} WHERE id = $1`, [id]);
      }
      const scope = await kit.api().scopeOf(suite.fixtures.a);
      const rows = await suite.app.get(ParcelRepository).ofOrders(scope, [order.codOrderId]);
      const chosenBy = async (predicate: (parcel: string) => string) =>
        (
          await kit
            .api()
            .sql<{ id: string }>(
              `SELECT id::text AS id FROM parcel WHERE "codOrderId" = $1 AND ${predicate('"parcel"')} ORDER BY id DESC`,
              [order.codOrderId],
            )
        ).map(({ id }) => id);
      const idsOf = (parcels: readonly ParcelRecord[]) => parcels.map(({ id }) => id);
      expect(await chosenBy(parcelInDoubtSql)).toEqual(idsOf(inDoubtOf(rows)));
      expect(await chosenBy(parcelNotAdoptedSql)).toEqual(idsOf(notAdoptedOf(rows)));
      expect(await chosenBy(parcelUnsettledSql)).toEqual(idsOf(holdingUnitsOf(rows)));
    });

    it('counts the parcel of a finished order, and gives it no age', async () => {
      const order = await kit.confirmed();
      const id = await kit.parcel(order, await kit.account('finds'));
      await kit.api().sql(`UPDATE parcel SET ${UNKNOWN}, "stateAt" = '2020-01-01T00:00:00Z' WHERE id = $1`, [id]);
      const scan = suite.app.get(DispatchScan);
      const open = await scan.parcelsInDoubt();
      await kit.api().sql(`UPDATE cod_order SET status = 'Delivered' WHERE id = $1`, [order.codOrderId]);

      const finished = await scan.parcelsInDoubt();

      expect(open.oldestAt).toEqual(new Date('2020-01-01T00:00:00Z'));
      expect(finished.count).toBe(open.count);
      expect(finished.oldestAt).not.toEqual(open.oldestAt);
    });

    it('says nothing of a parcel of another business', async () => {
      const order = await kit.confirmed();
      const id = await kit.parcel(order, await kit.account('finds'));
      await kit.api().sql(`UPDATE parcel SET ${UNKNOWN} WHERE id = $1`, [id]);
      const parcels = suite.app.get(ParcelRepository);

      const answers = [];
      for (const business of [suite.fixtures.a, suite.fixtures.b]) {
        answers.push(await parcels.hasInDoubt(await kit.api().scopeOf(business), order.codOrderId));
      }

      expect(answers).toEqual([true, false]);
    });
  },
);

describe('archiving a store with a parcel nobody answered for', { timeout: TEST_TIMEOUT_MS }, () => {
  const archive = async (id: string) =>
    (await kit.api().rest('POST', '/admin-api', { query: ARCHIVE_STORE, variables: { id } })).body;
  const ARCHIVED = { data: { archiveStore: { status: 'archived' } } };
  const REFUSED = { errors: [{ extensions: { code: 'carriers.store-awaits-parcel-answer' } }] };

  const expectFoundLaterToHoldNothing = async (accountId: string, findIt: () => Promise<unknown>): Promise<void> => {
    const scan = suite.app.get(DispatchScan);
    const gauges = async () => [await scan.parcelsNotAdopted(), (await scan.parcelsInDoubt()).count];
    const before = await gauges();
    await findIt();
    expect(await gauges()).toEqual(before);
    const removed = await kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));
    expect(removed.status, removed.text).toBeLessThan(300);
  };

  it('is refused until it is answered, and one found after the archive holds no gauge and no account', async () => {
    const { a, b } = suite.fixtures;
    const order = await kit.confirmed(a.stores[1]);
    const accountId = await kit.account('finds');
    await kit.api().sql(`UPDATE cod_order SET status = 'Cancelled' WHERE id = $1`, [order.codOrderId]);
    const id = await kit.parcel(order, accountId);
    const change = (to: string) => kit.api().sql(`UPDATE parcel SET ${to} WHERE id = $1`, [id]);

    const refusals = [await archive(order.storeId)];
    for (const waiting of [UNKNOWN, `"foundNumber" = 'T-1', "neverSentAt" = now(), "neverSentBy" = 'member'`]) {
      await change(waiting);
      refusals.push(await archive(order.storeId));
    }
    await kit.api().asOwner(b);
    const foreign = await archive(b.stores[1].id);
    await kit.api().asOwner(a);
    await change('"handledAt" = now()');

    expect(refusals).toMatchObject([REFUSED, REFUSED, REFUSED]);
    expect([foreign, await archive(order.storeId)]).toMatchObject([ARCHIVED, ARCHIVED]);
    await expectFoundLaterToHoldNothing(accountId, () => change('"handledAt" = NULL'));
  });
});
