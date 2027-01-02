import { STOCK_EXPORT_MAX } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ExportStockService } from '../../application/sheet/export-stock.service';
import type { StockRow } from '../../domain/ports/stock-reads.port';
import type { SheetRights } from '../../domain/sheet-verdict';
import { DEPOT, LocationWorld } from '../fakes/location-world';
import { EVERY_RIGHT, WITHOUT_LOCATIONS_RIGHT } from '../fakes/sheet-world';
import { CALLER } from '../fakes/stock-world';

const rowOf = (variantId: string): StockRow => ({
  ...{ id: `9${variantId}`, variantId, productId: '8', storeId: '5', title: 'P8', name: `V${variantId}`, sku: '' },
  ...{ onHand: 5, allocated: 0, damagedQty: 0, lowQuantity: null, unitCost: 900, shelfCounts: 0 },
  ...{ isLow: false, isOut: false, isRemoved: false, hasOtherOptions: false },
});

describe('a stock export', () => {
  let world: LocationWorld;
  let depot: string;
  beforeEach(async () => {
    world = new LocationWorld();
    world.opened();
    depot = await world.added(DEPOT);
  });

  const exported = async (variantIds: readonly string[], rights: SheetRights = EVERY_RIGHT) => {
    for (const variantId of variantIds) world.onHand.set(variantId, 5);
    let written: readonly (readonly (string | number | null)[])[] = [];
    let recordedCount = 0;
    const { isCut } = await new ExportStockService({
      rows: { onSaleIn: (_scope, _storeId, limit) => Promise.resolve(variantIds.slice(0, limit).map(rowOf)) },
      files: {
        write: (_format, _header, rows) => {
          written = rows;
          return Promise.resolve({ bytes: new Uint8Array(), contentType: 'text/csv', extension: 'csv' });
        },
      },
      activity: { recordSheet: (_caller, { rowCount }) => Promise.resolve(void (recordedCount = rowCount)) },
      places: world.book,
    }).export(CALLER, 'csv', rights);
    return { rows: written, isCut, recordedCount };
  };

  it('has a row for each location of a variant, with the units there', async () => {
    world.unitsAt('41', depot, 2);

    const { rows, recordedCount } = await exported(['41', '42']);

    expect(rows.map(([variantId, , , location, units]) => [variantId, location, units])).toEqual([
      ['41', 'My store', 3],
      ['41', 'Depot', 2],
      ['42', 'My store', 5],
      ['42', 'Depot', 0],
    ]);
    expect(recordedCount).toBe(4);
  });

  it('reads the units of every location at once', async () => {
    await world.added(DEPOT);

    await exported(['41', '42']);

    expect(world.unitsReads).toBe(1);
  });

  it('is cut between two variants, never beyond the most rows a file has', async () => {
    await world.added(DEPOT);
    const variantIds = Array.from({ length: Math.floor(STOCK_EXPORT_MAX / 3) + 1 }, (_each, index) =>
      String(index + 1),
    );

    const { rows, isCut } = await exported(variantIds);

    expect([rows.length, isCut]).toEqual([STOCK_EXPORT_MAX - (STOCK_EXPORT_MAX % 3), true]);
  });

  it('has one row for a variant when the member may not see locations', async () => {
    const { rows } = await exported(['41'], WITHOUT_LOCATIONS_RIGHT);

    expect(rows).toEqual([['41', '', 'V41', 5, null, 900]]);
  });
});
