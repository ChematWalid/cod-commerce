import { TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R, type TrackingDetail } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { ApplyParcelEventService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(987, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

describe('label statuses and courier notes (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  const dispatched = async () => {
    const made = await aParcel('finds', answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    await kit.api().asOwner(suite.fixtures.a);
    return made;
  };
  let names = 0;
  const aStatus = async (business: BusinessFixture, body: object = {}): Promise<string> => {
    await kit.api().asOwner(business);
    names += 1;
    const made = await kit
      .api()
      .rest('POST', '/custom-status', { kind: 'label', name: `Label ${String(names)}`, color: 'teal', ...body });
    expect(made.status, made.text).toBe(201);
    await kit.api().asOwner(suite.fixtures.a);
    return (made.body as { id: string }).id;
  };
  const toggle = (useLabelStatuses: boolean) =>
    kit.api().rest('PUT', '/order-settings', { requireCancelReason: false, useLabelStatuses });
  const set = (ids: readonly string[], statusId: string | null) =>
    kit.api().rest('PUT', R.labelStatus, { ids, statusId });
  const detail = async (id: string) =>
    (await kit.api().rest('GET', pathOf(R.parcel, id))).body as unknown as TrackingDetail;
  const listed = async (id: string) => {
    const { body } = await kit.api().rest('GET', `${R.list}?limit=100`);
    return (body as unknown as { items: TrackingDetail[] }).items.find((row) => row.id === id);
  };
  const stored = async (id: string) =>
    (await kit.api().sql<{ labelStatusId: string | null }>('SELECT "labelStatusId" FROM cod_order WHERE id = $1', [id]))
      .map((row) => row.labelStatusId)
      .at(0);

  it('sets and clears the label of several parcels, shown only while the business uses labels', async () => {
    // Arrange
    const first = (await dispatched()).order.codOrderId;
    const second = (await dispatched()).order.codOrderId;
    const statusId = await aStatus(suite.fixtures.a);
    await toggle(true);

    // Act + Assert
    const done = await set([first, second], statusId);
    expect([done.status, done.body]).toEqual([200, { updated: 2 }]);
    expect((await detail(first)).labelStatus).toMatchObject({ id: statusId, color: 'teal' });
    expect((await listed(second))?.labelStatus).toMatchObject({ id: statusId });
    await toggle(false);
    expect((await detail(first)).labelStatus).toBeNull();
    expect((await listed(second))?.labelStatus).toBeNull();
    await toggle(true);
    await set([first], null);
    expect((await detail(first)).labelStatus).toBeNull();
    expect(await stored(second)).toBe(statusId);
  });

  it('refuses a status that is not an active label of the business, and another business, changing nothing', async () => {
    // Arrange
    const id = (await dispatched()).order.codOrderId;
    const orderKind = await aStatus(suite.fixtures.a, { kind: 'order' });
    const inactive = await aStatus(suite.fixtures.a, { isActive: false });
    const ofB = await aStatus(suite.fixtures.b);
    const ofA = await aStatus(suite.fixtures.a);

    // Act
    const answers = [await set([id], orderKind), await set([id], inactive), await set([id], ofB)];
    const unknownOrder = await set([id, '999999'], ofA);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = [await set([id], ofB), await set([id], null)];

    // Assert
    expect(answers.map(({ status, body }) => [status, body['code']])).toEqual([
      [422, C.LABEL_STATUS_UNUSABLE],
      [422, C.LABEL_STATUS_UNUSABLE],
      [404, C.LABEL_STATUS_NOT_FOUND],
    ]);
    expect([unknownOrder.status, ...byB.map(({ status }) => status)]).toEqual([404, 404, 404]);
    expect(await stored(id)).toBeNull();
  });

  it('asks tracking.update and reaches only the orders the member lists', async () => {
    // Arrange
    const id = (await dispatched()).order.codOrderId;

    // Act
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.view-all', 'tracking.view']);
    const forbidden = await set([id], null);
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'tracking.view', 'tracking.update']);
    const unassigned = await set([id], null);

    // Assert
    expect([forbidden.status, unassigned.status]).toEqual([403, 404]);
  });

  it("keeps a courier's note under Notes once and out of the logs", async () => {
    // Arrange
    const { order, parcelId } = await dispatched();
    const note = 'Buyer asks to call Karim at 0555000111';
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));
    const event = {
      parcelId,
      eventKey: 'note-1',
      occurredAt: new Date(),
      status: null,
      rawStatus: null,
      source: 'carrier' as const,
      note,
    };

    // Act
    const events = suite.app.get(ApplyParcelEventService);
    await events.apply(await kit.api().scopeOf(suite.fixtures.a), event);
    await events.apply(await kit.api().scopeOf(suite.fixtures.a), event);
    const opened = await detail(order.codOrderId);

    // Assert
    expect(opened.notes.map(({ text }) => text)).toEqual([note]);
    expect(opened.hasCourierNotes).toBe(true);
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toContain('Karim');
    for (const spy of logged) spy.mockRestore();
  });
});
