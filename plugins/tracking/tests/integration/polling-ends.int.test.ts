import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { trackingActionsKit } from './parcel-actions-kit';
import { nowAt, pollingKit } from './polling-kit';

const suite = dispatchSuite(937, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const actions = trackingActionsKit(suite, kit);
const { accountOf, poll, makeDue } = pollingKit(suite, kit);

describe('polling a parcel that ended', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  it('asks about an end staff said just as long, and stops at the same limit', async () => {
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    await actions.hear(parcelId, 'delivered', { source: 'staff', actorId: 1, rawStatus: null });
    actions.carrier.statuses = nowAt('delivered', 'livre');

    await poll(accountId);
    const early = actions.carrier.asked.length;
    await kit.api().sql(`UPDATE parcel SET "lastEventAt" = now() - interval '15 days' WHERE id = $1`, [parcelId]);
    await makeDue(parcelId);
    await poll(accountId);

    expect([early, actions.carrier.asked.length]).toEqual([1, 1]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ checksStoppedAt: expect.any(Date) as Date });
  });

  it.each([
    ['a word we do not map', null, 'partiel'],
    ['a mapped word', 'returning', 'retour'],
  ] as const)('keeps %s heard after the end once, however often it is polled', async (_case, status, word) => {
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    await actions.hear(parcelId, 'delivered', { rawStatus: 'livre' });
    actions.carrier.statuses = nowAt(status, word);

    for (let polls = 0; polls < 2; polls += 1) {
      await makeDue(parcelId);
      await poll(accountId);
    }

    expect(await actions.historyOf(parcelId)).toEqual(['delivered', status]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'delivered', rawStatus: word });
  });

  it('shows a carrier that is only polled contradicting the end it told itself', async () => {
    const { parcelId, order } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    for (const [status, word] of [
      ['delivered', 'livre'],
      ['returned', 'retour_recu'],
    ] as const) {
      actions.carrier.statuses = nowAt(status, word);
      await makeDue(parcelId);
      await poll(accountId);
    }

    expect(await kit.rowOf(parcelId)).toMatchObject({
      ...{ trackingStatus: 'delivered', rawStatus: 'retour_recu', disputedAt: expect.any(Date) as Date },
    });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });
});
