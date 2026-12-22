import { CATALOG_IMPORT_OBJECT_STORAGE, type CatalogImportObjectStorage } from '@cod/plugin-catalog-import';
import { TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { PdfLabelRenderer } from '../../infrastructure/labels/pdf-label-renderer';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(990, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

const MEMBER = ['orders.view', 'orders.view-all'] as const;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

describe('parcel labels (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  const print = (ids: readonly string[]) => kit.api().rest('POST', R.labels, { ids });
  const codeOf = ({ status, body }: Awaited<ReturnType<typeof print>>) => [status, body['code']];
  /** What was drawn and which private keys were written while the test ran. */
  const watched = () => ({
    render: vi.spyOn(suite.app.get(PdfLabelRenderer), 'render'),
    write: vi.spyOn(suite.app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE), 'write'),
  });
  afterEach(() => {
    vi.restoreAllMocks();
    Object.assign(fakes.finds.capabilities, { ownLabel: false });
  });

  it('answers an hour-long link to one private PDF, a page per order as asked, with the edited buyer', async () => {
    // Arrange
    const [first, second] = [await kit.dispatched(), await kit.dispatched()];
    await kit
      .api()
      .sql(
        `UPDATE cod_order SET "customerName" = 'محمد Edited', "phoneE164" = '+213661000999', address = 'New street' WHERE id = $1`,
        [first.id],
      );
    const { render, write } = watched();
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));

    // Act
    const answer = await print([second.id, first.id]);

    // Assert
    expect(answer.status, answer.text).toBe(200);
    const parcels = [await kit.rowOf(second.parcelId), await kit.rowOf(first.parcelId)];
    const labels = render.mock.calls[0]?.[0] ?? [];
    expect(labels.map(({ trackingNumber }) => trackingNumber)).toEqual(
      parcels.map(({ trackingNumber }) => trackingNumber),
    );
    expect(labels[1]).toMatchObject({ recipient: 'محمد Edited', phone: '0661000999', address: 'New street' });
    expect(labels[1]?.items[0]?.label).toEqual(expect.any(String));
    const [key, bytes] = write.mock.calls[0] ?? [];
    expect(write).toHaveBeenCalledTimes(1);
    expect(key).toMatch(new RegExp(`^documents/b/${suite.fixtures.a.businessId}/labels/\\d+/file$`));
    expect(
      Buffer.from(bytes as Uint8Array)
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    expect(answer.body['url']).toContain(key);
    const left = Date.parse(String(answer.body['expiresAt'])) - Date.now();
    expect(left).toBeGreaterThan(HOUR_MS - MINUTE_MS);
    expect(left).toBeLessThanOrEqual(HOUR_MS);
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toMatch(/Edited|661000999|New street/);
  });

  it('refuses the whole request for an unknown, undispatched or carrier-printed parcel, writing nothing', async () => {
    // Arrange
    const { id } = await kit.dispatched();
    const taken = await kit.dispatched('idempotent');
    await kit.asked('undispatch', taken.id);
    const { write } = watched();

    // Act
    const unknown = await print([id, '999999']);
    const undispatched = await print([id, taken.id]);
    Object.assign(fakes.finds.capabilities, { ownLabel: true });
    const theirs = await print([id]);
    const many = await print(Array.from({ length: 101 }, (_, index) => String(index + 1)));

    // Assert
    expect([unknown, undispatched, theirs, many].map(codeOf)).toEqual([
      [404, C.NOT_FOUND],
      [404, C.NOT_FOUND],
      [422, C.CARRIER_LABEL_UNAVAILABLE],
      [422, C.INVALID_INPUT],
    ]);
    expect(write).not.toHaveBeenCalled();
  });

  it('asks orders.print-labels, reaches only the orders the member lists, and never another business', async () => {
    // Arrange
    const { id } = await kit.dispatched();
    const { write } = watched();

    // Act
    await kit.api().asMember(suite.fixtures.a, [...MEMBER, 'tracking.view']);
    const forbidden = await print([id]);
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.print-labels']);
    const unassigned = await print([id]);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = await print([id]);
    const written = write.mock.calls.length;
    await kit.api().asMember(suite.fixtures.a, [...MEMBER, 'orders.print-labels']);
    const allowed = await print([id]);

    // Assert
    expect([forbidden.status, unassigned.status, byB.status, allowed.status]).toEqual([403, 404, 404, 200]);
    expect(written).toBe(0);
  });
});
