import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ParcelActionPurge } from '../../application/parcel-action-purge.service';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite } from './dispatch-kit';
import { parcelActionsKit } from './parcel-actions-kit';

const DAY_MS = 86_400_000;
const DRIVER_PHONE = '+213555000009';

const suite = dispatchSuite(1002);
const kit = dispatchKit(suite);
const actions = parcelActionsKit(suite, kit);

describe('what a parcel action keeps, and for how long (#638)', { timeout: TEST_TIMEOUT_MS }, () => {
  it("saves what a retry needs of the carrier's answer, never the driver's phone, and nothing once over", async () => {
    // Arrange
    const { id, trackingNumber } = await actions.parcelAt(await kit.account('finds'));
    const needed = {
      trackingNumber,
      status: 'in-transit',
      rawStatus: 'Moving',
      occurredAt: '2026-12-22T10:00:00+01:00',
      eventKey: 'k-1',
      note: 'Call first',
    };
    const event = { ...needed, driverPhone: DRIVER_PHONE, courierName: 'Synthetic' };
    actions.server().answer('POST /statuses', { synthetic: true, body: { events: [event] } });
    await actions.start('refresh', [id]);
    actions.settleFaults.push(new Error('synthetic'));

    // Act
    await expect(actions.run(id)).rejects.toThrow('synthetic');
    const waiting = await actions.actionOf(id);
    await actions.run(id);

    // Assert
    expect(waiting).toMatchObject({ status: 'open', carrierOutcome: [needed] });
    expect(JSON.stringify(waiting)).not.toMatch(/555000009|courierName/);
    expect(actions.settled.at(-1)).toMatchObject({ parcelId: id, outcome: [needed] });
    expect(await actions.actionOf(id)).toMatchObject({ status: 'done', carrierOutcome: null });
  });

  it("deletes every business's requests that ended over 30 days ago, and no open one", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const ended = async (business: BusinessFixture, daysAgo: number, status: string) => {
      const { id } = await actions.parcelAt(await kit.account('finds', {}, business), business);
      await actions.start('undispatch', [id], business);
      const at = new Date(Date.now() - daysAgo * DAY_MS);
      await kit.api().sql(
        `UPDATE parcel_action SET status = $2, "settledAt" = CASE $2 WHEN 'open' THEN NULL ELSE $3::timestamptz END,
             "createdAt" = $3 WHERE "parcelId" = $1`,
        [id, status, at],
      );
      return id;
    };
    const old = [await ended(a, 31, 'done'), await ended(a, 31, 'failed'), await ended(b, 31, 'refused')];
    const kept = [await ended(a, 29, 'done'), await ended(b, 0, 'failed'), await ended(b, 31, 'open')];
    const purge = suite.app.get(ParcelActionPurge);
    const countOf = async (ids: readonly string[]) =>
      (await Promise.all(ids.map((id) => actions.actionsOf(id)))).map((rows) => rows.length);

    // Act
    const outcomes = [await purge.run(new Date()), await purge.run(new Date())];

    // Assert
    expect(outcomes).toEqual([{ deleted: 3 }, { deleted: 0 }]);
    expect(await countOf(old)).toEqual([0, 0, 0]);
    expect(await countOf(kept)).toEqual([1, 1, 1]);
  });
});
