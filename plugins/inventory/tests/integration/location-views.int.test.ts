import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';
import { stockSheetKit } from './stock-sheet-kit';

const suite = orderStockSuite(961);
const kit = dispatchKit(suite, orderEditKit(suite));
const sheets = stockSheetKit(suite, kit);
const stock = stockApiKit(kit);
const reads = stockReadsKit(kit);

const WITHOUT_LOCATIONS: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key).filter(
  (key) => key !== 'inventory.locations.view',
);

describe('locations in the stock list and history', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;

  const moved = async (title: string, business = a()) => {
    await stock.asOwnerOf(business);
    const { variantId } = await stock.productOf(title);
    await stock.counted({ variantId, quantity: 5 });
    const depot = await stock.located({ name: `Depot ${title}` });
    const [main] = await kit.api().sql<{
      id: string;
      name: string;
    }>('SELECT id::text AS id, name FROM inventory_location WHERE "storeId" = $1 AND "holdsRest"', [business.stores[0].id]);
    if (main === undefined) throw new Error('the store has no first location');
    const transfer = { variantId, fromLocationId: main.id, toLocationId: depot, quantity: 2 };
    expect((await stock.transfer(transfer)).status).toBe(204);
    return { variantId, depot, depotName: `Depot ${title}`, main };
  };

  it('give the units at each location and both ends of a transfer', async () => {
    const { variantId, depot, depotName, main } = await moved('Named');

    const [listed] = (await reads.listed()).filter((variant) => variant.variantId === variantId);
    const atDepot = await reads.history({ variantId, locationId: depot });

    expect(listed?.places).toEqual(
      expect.arrayContaining([
        { locationId: main.id, name: main.name, quantity: 3 },
        { locationId: depot, name: depotName, quantity: 2 },
      ]),
    );
    expect(atDepot.items.map(({ location }) => location)).toEqual([
      { name: depotName, transfer: { from: main.name, to: depotName }, closed: null },
    ]);
  });

  it('come back from an export unchanged, and take no location of another store', async () => {
    const { variantId, depotName } = await moved('Sheeted');
    await stock.asOwnerOf(a(), a().stores[1]);
    const foreign = await stock.located({ name: 'Elsewhere' });
    await stock.asOwnerOf(a());

    const { bytes, rows } = await sheets.exported();
    const unchanged = await sheets.previewed((await sheets.uploadedBytes(bytes)).importId);
    const header = 'variant_id,location,quantity';
    const { importId } = await sheets.uploaded(header, `${variantId},${foreign},9`);
    const refused = await sheets.previewed(importId);

    expect(rows.filter(([id]) => id === variantId).map((row) => row[3])).toContain(depotName);
    expect(unchanged).toMatchObject({ changes: [], problems: [] });
    expect(refused.problems.map(({ problem }) => problem)).toEqual(['location-not-found']);
  });

  it('say nothing of locations to a member who may not see them', async () => {
    const { variantId, depot } = await moved('Hidden');
    await kit.api().asMember(a(), WITHOUT_LOCATIONS);

    const listed = await reads.listed();
    const entries = await reads.history({ variantId });
    const narrowed = await reads.ask('/inventory/history', { locationId: depot });

    expect(listed.every((variant) => variant.places === undefined)).toBe(true);
    expect(entries.items.every((entry) => entry.location === undefined)).toBe(true);
    expect(narrowed.status, narrowed.text).toBe(403);
    await stock.asOwnerOf(a());
  });

  it('find nothing at a location of another business', async () => {
    const theirs = await moved('Theirs');
    const ours = await moved('Ours', b());

    const atTheirs = await reads.history({ locationId: theirs.depot });
    const atOurs = await reads.history({ locationId: ours.depot });
    const everywhere = await reads.history();

    expect(atTheirs.items).toEqual([]);
    expect(atOurs.items.map(({ variantId }) => variantId)).toEqual([ours.variantId]);
    expect(everywhere.items.length).toBeGreaterThan(0);
    expect(everywhere.items.every(({ variantId }) => variantId === ours.variantId)).toBe(true);
    await stock.asOwnerOf(a());
  });
});
