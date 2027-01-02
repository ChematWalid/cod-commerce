import { CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PRICE_RETRY_SECONDS } from '../../domain/constants';
import { Destinations } from '../../infrastructure/destinations';
import { PriceReader } from '../../infrastructure/price-reader';
import { accountOf, apiWith, FakeYalidine, listed, SYSTEM } from '../fixtures/fake-yalidine';
import { COMMUNES, PLACES, wilaya, WILAYAS, withPlaces } from '../fixtures/places';

const FEES = 'GET /v1/fees/';

/** A carrier that bills every commune the same, `secondsEach` slow. */
function world(secondsEach = 0) {
  const billed = { home: 600 };
  const { api, signals, clock } = apiWith();
  const carrier = withPlaces(new FakeYalidine()).on(FEES, ({ url }) => {
    clock.ms += secondsEach * 1_000;
    const rows = COMMUNES.filter((row) => String(row.wilaya_id) === url.searchParams.get('to_wilaya_id'));
    const entries = rows.map(({ id, name }) => [
      id,
      { commune_name: name, express_home: billed.home, express_desk: 300 },
    ]);
    return { json: { per_commune: Object.fromEntries(entries) as object } };
  });
  const destinations = new Destinations({ system: SYSTEM, api, places: PLACES, signals });
  const reader = new PriceReader({ system: SYSTEM, api, destinations, places: PLACES, signals, now: () => clock.ms });
  const read = (account = accountOf()) => reader.read(account, carrier.call);
  const tables = () => carrier.sent('GET').filter((path) => path.startsWith('/v1/fees/'));
  return { billed, carrier, signals, read, tables };
}

describe('PriceReader', () => {
  it('asks one table per wilaya the carrier serves, from the departure wilaya, and prices every commune', async () => {
    // Arrange
    const { carrier, read, tables, signals } = world();
    carrier.on('GET /v1/wilayas/', listed([...WILAYAS, wilaya(33, 'Illizi', 0)]));

    // Act
    const rates = await read();

    // Assert
    expect(tables()).toEqual([6, 16, 28].map((to) => `/v1/fees/?from_wilaya_id=16&to_wilaya_id=${String(to)}`));
    expect(rates).toHaveLength(4 + 6);
    expect(signals.seen).toEqual([]);
  });

  it('stops in time without a part of the prices, and goes on from the tables it has', async () => {
    // Arrange
    const { read, tables } = world(10);

    // Act
    const first = read();

    // Assert
    await expect(first).rejects.toStrictEqual(new CarrierRateLimitedError(PRICE_RETRY_SECONDS));
    expect(tables()).toHaveLength(2);
    expect(await read()).toHaveLength(10);
    expect(tables()).toHaveLength(3);
  });

  it('reads the prices of today again right after a complete read', async () => {
    const { billed, read } = world();
    const homePrices = async () => new Set((await read())?.map(({ home }) => home));
    expect(await homePrices()).toEqual(new Set([600]));

    billed.home = 700;

    expect(await homePrices()).toEqual(new Set([700]));
  });

  it('lets the "too many requests" of the carrier through', async () => {
    // Arrange
    const { carrier, read } = world();
    carrier.on(FEES, { status: 429, headers: { 'retry-after': '40' } });

    // Act and assert
    await expect(read()).rejects.toStrictEqual(new CarrierRateLimitedError(40));
  });

  it('has no prices for a departure wilaya the carrier does not list, and says so', async () => {
    // Arrange
    const { read, signals, tables } = world();

    // Act
    const rates = await read(accountOf({ config: { departureWilaya: '68' } }));

    // Assert
    expect(rates).toBeNull();
    expect(tables()).toEqual([]);
    expect(signals.seen).toEqual(['prices place_unmatched']);
  });

  it('reports the communes and the prices it could not use, once each', async () => {
    // Arrange
    const { carrier, read, signals } = world();
    const fee = { commune_name: 'Bejaia', express_home: 0, express_desk: '300' };
    carrier.on(FEES, { json: { per_commune: { 601: fee } } });

    // Act
    const rates = await read();

    // Assert
    expect(rates).toEqual([]);
    expect(signals.seen).toEqual(['prices place_unmatched', 'prices price_unreadable']);
  });
});
