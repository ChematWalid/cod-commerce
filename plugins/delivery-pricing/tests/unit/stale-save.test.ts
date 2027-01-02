import { DELIVERY_PRICING_ERROR_CODES as C, toSnowflake } from '@cod/shared';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliveryPricingErrorOf, restStatusOf } from '../../api/error-mapping';
import { CarrierSyncService } from '../../application/carrier-sync.service';
import { STALE_SAVES_METRIC } from '../../domain/constants';
import { StaleFeeGroupError } from '../../domain/errors';
import type { FeeGroupRecord } from '../../domain/fee-group';
import { FixedCarrierRates } from '../fakes/in-memory-fee-groups';
import { ctx, groupInput, STORE_A1, STORE_A2, STORE_B1, world } from '../support/world';

const ACCOUNT = toSnowflake('77');
const STALE = { code: C.STALE };
const CSV_HEADER = 'level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled';
type World = ReturnType<typeof world>;

const commune = (homePrice: number) => ({
  codeOns: 1601,
  homePrice,
  deskPrice: null,
  deliveryEnabled: null,
  deskEnabled: null,
});

/** The carrier's own sync of Alger, or of one of its communes, at `home`. */
const syncOf = (w: World, home: number, codeOns: number | null = null) =>
  new CarrierSyncService(
    w.ports,
    new FixedCarrierRates([{ provinceCode: '16', codeOns, home, desk: 400 }]),
  ).syncAccount(ctx, STORE_A1, ACCOUNT);

const importOf = (w: World, id: string, row: string) =>
  w.csvImport.import(ctx, STORE_A1, id, {
    bytes: new TextEncoder().encode(`${CSV_HEADER}\r\n${row}`),
    dryRun: false,
  });

const raiseOf = (w: World, id: string) =>
  w.adjusting.adjust(ctx, STORE_A1, id, {
    provinceCodes: ['16'],
    kind: 'amount',
    value: 50,
    home: true,
    desk: false,
    includeCommunes: false,
  });

/** Every way a price of the option can change while an editor is open. */
const WRITERS: readonly (readonly [string, (w: World, id: string) => Promise<unknown>])[] = [
  ['a carrier sync of a wilaya', (w) => syncOf(w, 900)],
  ['a carrier sync of a commune only', (w) => syncOf(w, 900, 1601)],
  ['a bulk raise', raiseOf],
  ['a CSV import of a wilaya', (w, id) => importOf(w, id, 'wilaya,16,,650,400,true,true')],
  ['a CSV import of a commune', (w, id) => importOf(w, id, 'commune,16,1601,450,,,')],
  [
    'one price for every commune',
    (w, id) => w.communePrices.set(ctx, STORE_A1, id, { provinceCode: '16', prices: { homePrice: 450 } }),
  ],
  ['a commune save', (w, id) => w.communes.set(ctx, STORE_A1, id, { provinceCode: '16', rows: [commune(450)] })],
  ['another save', (w, id) => w.saving.update(ctx, STORE_A1, id, groupInput({ carrierId: ACCOUNT }, 620))],
];

/** An option of A1 that names the account, as an editor loads it. */
async function loadedGroup(w: World): Promise<FeeGroupRecord> {
  w.carrier.accounts.add(`${STORE_A1.businessId}:${ACCOUNT}`);
  return w.saving.create(ctx, STORE_A1, groupInput({ carrierId: ACCOUNT }));
}

afterEach(() => {
  metrics.disable();
  vi.restoreAllMocks();
});

describe('saving prices read before another write (issue 360)', () => {
  it.each(WRITERS)('refuses both saves after %s, and writes nothing', async (_label, write) => {
    // Arrange
    const w = world();
    const { id, updatedAt } = await loadedGroup(w);
    const expectedUpdatedAt = updatedAt.toISOString();
    await write(w, id);
    const written = await w.reads.get(ctx, STORE_A1, id);

    // Act and Assert
    await expect(
      w.saving.update(ctx, STORE_A1, id, groupInput({ name: 'Renamed', expectedUpdatedAt })),
    ).rejects.toMatchObject(STALE);
    await expect(
      w.communes.set(ctx, STORE_A1, id, { provinceCode: '16', rows: [commune(1)], expectedUpdatedAt }),
    ).rejects.toMatchObject(STALE);
    expect(await w.reads.get(ctx, STORE_A1, id)).toEqual(written);
  });

  it.each(WRITERS)('refuses to apply an import previewed before %s, and writes nothing', async (_label, write) => {
    // Arrange
    const w = world();
    const { id } = await loadedGroup(w);
    const bytes = new TextEncoder().encode(`${CSV_HEADER}\r\nwilaya,31,,640,400,true,true`);
    const preview = await w.csvImport.import(ctx, STORE_A1, id, { bytes, dryRun: true });
    const expectedUpdatedAt = preview.updatedAt.toISOString();
    await write(w, id);
    const written = await w.reads.get(ctx, STORE_A1, id);

    // Act
    const apply = w.csvImport.import(ctx, STORE_A1, id, { bytes, dryRun: false, expectedUpdatedAt });

    // Assert
    await expect(apply).rejects.toMatchObject(STALE);
    expect(await w.reads.get(ctx, STORE_A1, id)).toEqual(written);
  });

  it('applies an import at the version its preview answered', async () => {
    // Arrange
    const w = world();
    const { id } = await loadedGroup(w);
    const bytes = new TextEncoder().encode(`${CSV_HEADER}\r\nwilaya,31,,640,400,true,true`);
    const { updatedAt } = await w.csvImport.import(ctx, STORE_A1, id, { bytes, dryRun: true });

    // Act
    const report = await w.csvImport.import(ctx, STORE_A1, id, {
      ...{ bytes, dryRun: false, expectedUpdatedAt: updatedAt.toISOString() },
    });

    // Assert
    expect(report).toMatchObject({ applied: true, updatedAt: report.group?.updatedAt });
  });

  it('accepts the version it was read at, each save answering the next one', async () => {
    // Arrange
    const w = world();
    const group = await loadedGroup(w);
    const first = groupInput({ carrierId: ACCOUNT, expectedUpdatedAt: group.updatedAt.toISOString() }, 610);

    // Act
    const saved = await w.saving.update(ctx, STORE_A1, group.id, first);
    const again = await w.communes.set(ctx, STORE_A1, group.id, {
      provinceCode: '16',
      rows: [commune(450)],
      expectedUpdatedAt: saved.updatedAt.toISOString(),
    });

    // Assert
    expect(again.communeRates).toEqual([expect.objectContaining({ codeOns: 1601, overrideHome: 450 })]);
  });

  it.each([undefined, null])('checks nothing for a client that sends %s', async (expectedUpdatedAt) => {
    // Arrange
    const w = world();
    const { id } = await loadedGroup(w);
    await syncOf(w, 900);

    // Act
    const saved = await w.saving.update(ctx, STORE_A1, id, groupInput({ name: 'Unchecked', expectedUpdatedAt }));

    // Assert
    expect(saved.name).toBe('Unchecked');
  });

  it('stays current after a carrier sync that moves no price', async () => {
    // Arrange
    const w = world();
    const { id } = await loadedGroup(w);
    await syncOf(w, 900);
    const synced = await w.reads.get(ctx, STORE_A1, id);

    // Act
    const result = await syncOf(w, 900);

    // Assert
    expect(result).toBe('synced');
    expect(await w.reads.get(ctx, STORE_A1, id)).toEqual(synced);
  });

  it.each([
    ['another business', STORE_B1],
    ['another store of the same business', STORE_A2],
  ])('answers not found, never stale, for an option of %s', async (_label, owner) => {
    // Arrange
    const w = world();
    const { id } = await w.saving.create(ctx, owner, groupInput());
    const expectedUpdatedAt = new Date(0).toISOString();
    const notFound = { code: C.NOT_FOUND };

    // Act and Assert
    await expect(w.saving.update(ctx, STORE_A1, id, groupInput({ expectedUpdatedAt }))).rejects.toMatchObject(notFound);
    await expect(
      w.communes.set(ctx, STORE_A1, id, { provinceCode: '16', rows: [], expectedUpdatedAt }),
    ).rejects.toMatchObject(notFound);
  });
});

/** Makes `getMeter` the process's meter source for one test. */
const meterFrom = (getMeter: () => unknown): void => {
  metrics.setGlobalMeterProvider({ getMeter } as unknown as MeterProvider);
};

describe('the refusal of a stale save', () => {
  it('answers 409, counts once without labels and logs the option', () => {
    // Arrange
    const added: unknown[] = [];
    meterFrom(() => ({
      createCounter: (name: string) => ({ add: (...args: unknown[]) => added.push([name, ...args]) }),
    }));
    const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
    const error = new StaleFeeGroupError(toSnowflake('1001'));

    // Act
    const mapped = deliveryPricingErrorOf(error);

    // Assert
    expect(mapped).toBe(error);
    expect(restStatusOf(error)).toBe(409);
    expect(added).toEqual([[STALE_SAVES_METRIC, 1]]);
    expect(info.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'delivery_pricing.save.stale', groupId: '1001' },
    ]);
  });

  it('is still answered when the meter fails', () => {
    // Arrange
    meterFrom(() => {
      throw new Error('no meter');
    });
    vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
    const error = new StaleFeeGroupError(toSnowflake('1001'));

    // Act and Assert
    expect(deliveryPricingErrorOf(error)).toBe(error);
  });
});
