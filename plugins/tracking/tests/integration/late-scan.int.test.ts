import { LATE_AFTER_HOURS, TRACKING_ROUTES as R } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { LateScanService } from '../../application/late-scan.service';
import { ApplyParcelEventService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const HOUR = 3_600_000;
const suite = dispatchSuite(988, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

describe('late parcels (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  const dispatched = async () => {
    const made = await aParcel('finds', answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    await kit.api().asOwner(suite.fixtures.a);
    const [row] = await kit
      .api()
      .sql<{ since: Date }>('SELECT "dispatchedAt" AS since FROM cod_order WHERE id = $1', [made.order.codOrderId]);
    return { ...made, id: made.order.codOrderId, since: row?.since.getTime() ?? 0 };
  };
  const scan = (at: number) => suite.app.get(LateScanService).run(new Date(at));
  const lateSinceOf = async (id: string) =>
    (await kit.api().sql<{ lateSince: Date | null }>('SELECT "lateSince" FROM cod_order WHERE id = $1', [id]))
      .map((row) => row.lateSince)
      .at(0);
  const lateIds = async () => {
    const { body } = await kit.api().rest('GET', `${R.list}?late=1&limit=100`);
    return (body as unknown as { items: { id: string }[] }).items.map((row) => row.id);
  };
  const move = async (parcelId: string, status: 'in-transit' | 'delivered', at: number) =>
    suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(suite.fixtures.a), {
      parcelId,
      eventKey: `late-${status}`,
      occurredAt: new Date(at),
      status,
      rawStatus: null,
      source: 'carrier',
    });

  it('flags a stage once it lasted too long, once, until the stage changes, and never a finished parcel', async () => {
    // Arrange
    const { id, parcelId, since } = await dispatched();
    const limit = since + (LATE_AFTER_HOURS['to-desk'] ?? 0) * HOUR;

    // Act + Assert
    await scan(limit - 1000);
    expect(await lateSinceOf(id)).toBeNull();
    await scan(limit + 1000);
    expect(await lateSinceOf(id)).toEqual(new Date(limit + 1000));
    expect(await lateIds()).toContain(id);
    await scan(limit + HOUR);
    expect(await lateSinceOf(id)).toEqual(new Date(limit + 1000));
    await move(parcelId, 'in-transit', Date.now());
    expect(await lateSinceOf(id)).toBeNull();
    expect(await lateIds()).not.toContain(id);
    await move(parcelId, 'delivered', Date.now());
    await scan(since + 10_000 * HOUR);
    expect(await lateSinceOf(id)).toBeNull();
  });

  it("flags each business's own parcels only for itself", async () => {
    // Arrange
    const { id, since } = await dispatched();

    // Act
    await scan(since + 1000 * HOUR);
    await kit.api().asOwner(suite.fixtures.b);

    // Assert
    expect(await lateSinceOf(id)).not.toBeNull();
    expect(await lateIds()).not.toContain(id);
  });
});
