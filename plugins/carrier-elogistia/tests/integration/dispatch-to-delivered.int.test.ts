import { CarrierCalls } from '@cod/plugin-carriers';
import { ProvinceReadService } from '@cod/plugin-geo';
import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { CarrierEventsService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { CARRIER_ROUTES, FLAG_KEYS, TRACKING_ROUTES } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { Logger } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeCarrierSite } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { CarrierElogistiaPlugin } from '../../carrier-elogistia.plugin';
import { commune, COMMUNES, CREATE, FEES, KEY, listed, TRACK } from '../fixtures/adapter-world';

const carrier = vi.hoisted((): { site: unknown } => ({ site: undefined }));

// Every request goes to the fake: no test may reach the real carrier.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => (carrier.site as FakeCarrierSite).call.http,
}));

const suite = dispatchSuite(997, {
  after: [TrackingPlugin, CarrierElogistiaPlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA],
});
const kit = dispatchKit(suite);

const minutesAgo = (minutes: number): string =>
  new Date(Date.now() - minutes * 60_000 + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
const history = (tracking: string, ...statuses: readonly string[]) => ({
  tracking,
  historique: statuses.map((Statut, index) => ({ Statut, Date: minutesAgo(statuses.length - index) })),
});

describe('Elogistia from dispatch to delivery (P5.S7)', { timeout: TEST_TIMEOUT_MS }, () => {
  let site: FakeCarrierSite;

  beforeAll(async () => {
    const geo = suite.app.get(ProvinceReadService);
    const names = new Map<string, readonly string[]>();
    for (const { code } of await geo.list()) {
      const { towns = [] } = await geo.byCode(code);
      names.set(
        String(Number(code)),
        towns.map(({ name }) => name),
      );
    }
    site = new FakeCarrierSite()
      .on(FEES, listed([...names.keys()].map((wilayaID) => ({ wilayaID, home: '400', stopdesk: '250' }))))
      .on(COMMUNES, ({ url }) => {
        const wilaya = url.searchParams.get('wilaya') ?? '';
        return listed((names.get(wilaya) ?? []).map((name) => commune(name, wilaya)));
      });
    carrier.site = site;
    await suite.app.get(FlagSeedService).converge();
    await suite.app.get(FlagAdminService).update('test', { key: FLAG_KEYS.experimentalCarriers, defaultEnabled: true });
  });

  /** One dispatch at a new Elogistia account of the business, whatever the carrier answers. */
  const sent = async (label: 'a' | 'b', name: string) => {
    const business: BusinessFixture = suite.fixtures[label];
    await kit.api().asOwner(business);
    const { id: accountId } = await kit.api().connect({
      system: 'elogistia',
      name: `Elogistia ${name} ${label}`,
      ...{ autoValidate: false, writeOpeningNote: false, openingAllowed: false },
      fields: { apiKey: KEY },
    });
    const order = await kit.confirmed(business.stores[0]);
    const scope = await kit.api().scopeOf(business);
    const parcelId = await insertParcel(suite.app, scope, {
      ...order,
      carrierAccountId: accountId,
      batchId: '9',
      reference: `ref-${order.codOrderId}`,
    });
    await kit.run(parcelId, business);
    return { order, parcelId, accountId, scope };
  };

  /** A parcel the carrier took as `tracking`. */
  const shipped = async (label: 'a' | 'b', tracking: string) => {
    site.on(CREATE, { json: { success: tracking, 'Frais de livraison': 0 } });
    const parcel = await sent(label, tracking);
    expect(await kit.rowOf(parcel.parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: tracking });
    return parcel;
  };

  /** What a poll does: asks the carrier in a guarded call, then applies what it said. */
  const poll = async ({ scope, accountId }: Awaited<ReturnType<typeof shipped>>, trackingNumber: string) => {
    const ref = { reference: 'x', trackingNumber, carrierParcelId: null };
    const result = await suite.app
      .get(CarrierCalls)
      .call(
        scope,
        accountId,
        async (adapter, account, call) => (await adapter.getStatuses?.(account, [ref], call)) ?? [],
      );
    if (!result.ok) throw new Error('the carrier call failed');
    return suite.app.get(CarrierEventsService).apply(scope, accountId, result.value);
  };

  it('delivers the order, once however often it is polled', async () => {
    // Arrange
    const parcel = await shipped('a', 'ELO-1');
    site.on(TRACK, { json: [history('ELO-1', 'Ramassée', 'En transit', 'Livrée')] });

    // Act
    await poll(parcel, 'ELO-1');
    await poll(parcel, 'ELO-1');

    // Assert
    const events = await kit
      .api()
      .sql<{ rawStatus: string }>('SELECT "rawStatus" FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [
        parcel.parcelId,
      ]);
    expect(events.map(({ rawStatus }) => rawStatus)).toEqual(['Ramassée', 'En transit', 'Livrée']);
    expect(await kit.orderRowOf(parcel.order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });

  it('asks staff what the buyer kept on "Partiel", moves nothing, and asks no more after "Livrée"', async () => {
    // Arrange
    const parcel = await shipped('a', 'ELO-part');
    const shown = async () =>
      (await kit.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, parcel.order.codOrderId))).body;
    site.on(TRACK, { json: [history('ELO-part', 'En transit', 'Partiel')] });

    // Act
    await poll(parcel, 'ELO-part');
    const asked = await shown();
    site.on(TRACK, { json: [history('ELO-part', 'En transit', 'Partiel', 'Livrée')] });
    await poll(parcel, 'ELO-part');

    // Assert
    expect(asked).toMatchObject({ saysPartlyAccepted: true, canDeliver: true, trackingStatus: 'in-transit' });
    expect(await shown()).toMatchObject({ saysPartlyAccepted: false, trackingStatus: 'delivered' });
  });

  it("moves only its own business's parcel when both have the same tracking number", async () => {
    // Arrange
    const ofA = await shipped('a', 'ELO-same');
    const ofB = await shipped('b', 'ELO-same');
    site.on(TRACK, { json: [history('ELO-same', 'Livrée')] });

    // Act
    await poll(ofA, 'ELO-same');

    // Assert
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ trackingStatus: 'delivered' });
    expect(await kit.rowOf(ofB.parcelId)).not.toMatchObject({ trackingStatus: 'delivered' });
  });

  it('shows the key in no answer and writes it in no log', async () => {
    // Arrange
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));
    const { accountId } = await shipped('a', 'ELO-masked');
    site.on(CREATE, { text: '<html>' });
    const unclear = await sent('a', 'unclear');

    // Act
    const answer = await kit.api().rest('GET', CARRIER_ROUTES.accounts);

    // Assert
    expect(await kit.rowOf(unclear.parcelId)).not.toMatchObject({ state: 'dispatched' });
    expect(answer.text).toContain(accountId);
    expect(answer.text).not.toContain(KEY);
    const lines = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(lines).toContain('answer_unreadable');
    expect(lines).not.toContain(KEY);
  });
});
