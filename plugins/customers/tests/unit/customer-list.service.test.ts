import { ACTIVITY_ACTIONS, customerExportQuerySchema, customerListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CustomerListService } from '../../application/customer-list.service';
import {
  CustomerPhoneSearchForbiddenError,
  CustomersForbiddenError,
  CustomerStandingForbiddenError,
} from '../../domain/errors';
import { buyerBansFake } from '../fakes/buyer-bans';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { A, aCaller, aRecord, listWorld, S1, S2 } from '../fakes/customer-records';

const listQuery = (query: Record<string, string> = {}) => customerListQuerySchema.parse(query);
const exportQuery = (query: Record<string, string> = {}) => customerExportQuerySchema.parse(query);

const serviceOf = (world: ReturnType<typeof listWorld>, orders: FakeBuyerOrder[] = []) =>
  new CustomerListService({
    customers: world.customers,
    activity: world.activity,
    files: world.files,
    bans: buyerBansFake(),
    orders: buyerOrdersFake(orders),
  });

const BOTH = [S1, S2];

describe('customers list (D4703, D4708, D4710)', () => {
  it('masks the phone of a caller without view-phone on every store, and shows it with it', async () => {
    // Arrange
    const world = listWorld();
    const service = serviceOf(world);

    // Act
    const masked = await service.list(aCaller({ view: [S1, S2], viewPhone: [S1] }), listQuery());
    const full = await service.list(aCaller({ view: [S1, S2], viewPhone: [S1, S2] }), listQuery());

    // Assert
    expect(masked.items[0]?.phone).toBe('0555 •• •• 11');
    expect(full.items[0]?.phone).toBe('+213555123411');
  });

  it('reads every customer for a business-wide viewer, and only those of its stores otherwise', async () => {
    // Arrange
    const world = listWorld();
    const service = serviceOf(world);

    // Act
    await service.list(aCaller({ view: [S1, S2] }), listQuery());
    await service.list(aCaller({ view: [S2] }), listQuery());

    // Assert
    expect(world.queries.map(({ query }) => query.reachStores)).toEqual([null, [S2]]);
  });

  it('refuses a store filter outside the grant and a caller granted nowhere', async () => {
    // Arrange
    const service = serviceOf(listWorld());

    // Act
    const outside = service.list(aCaller({ view: [S1] }), listQuery({ storeId: S2 }));
    const nowhere = service.list(aCaller(), listQuery());

    // Assert
    await expect(outside).rejects.toBeInstanceOf(CustomersForbiddenError);
    await expect(nowhere).rejects.toBeInstanceOf(CustomersForbiddenError);
  });

  it('refuses a phone search from a masked viewer and splits a name search from a phone search', async () => {
    // Arrange
    const world = listWorld();
    const service = serviceOf(world);
    const seeing = aCaller({ view: [S1, S2], viewPhone: [S1, S2] });

    // Act
    const refused = service.list(aCaller({ view: [S1, S2] }), listQuery({ search: '0555 12' }));
    await service.list(seeing, listQuery({ search: '0555 12' }));
    await service.list(aCaller({ view: [S1, S2] }), listQuery({ search: 'Ami' }));

    // Assert
    await expect(refused).rejects.toBeInstanceOf(CustomerPhoneSearchForbiddenError);
    expect(world.queries.map(({ query }) => [query.phoneDigits, query.nameText])).toEqual([
      ['55512', null],
      [null, 'Ami'],
    ]);
  });

  it('merges the tab bounds into the filter and pages by offset', async () => {
    // Arrange
    const world = listWorld();

    // Act
    const page = await serviceOf(world).list(
      aCaller({ view: [S1, S2] }),
      listQuery({ view: 'repeat', ordersMax: '5', page: '3', limit: '20' }),
    );

    // Assert
    expect(world.queries[0]).toMatchObject({
      query: { filter: { ordersMin: 2, ordersMax: 5 } },
      offset: 40,
      limit: 20,
    });
    expect(page).toMatchObject({ page: 3, limit: 20, total: 1 });
  });
});

describe("customers contact in the viewer's stores (D4722)", () => {
  const PHONE = '+213555123411';
  const record = aRecord({ storeIds: [S1, S2], name: 'Nadia', wilayaCode: '16', communeOns: 1601 });
  const orders = (): FakeBuyerOrder[] => [
    aBuyerOrder(A.businessId, S1, PHONE, { name: 'Sara', wilayaCode: '31', communeOns: 3101 }),
    aBuyerOrder(A.businessId, S2, PHONE, { name: 'Nadia' }),
  ];

  it("lists and exports a one-store viewer the contact of the customer's latest order in its stores", async () => {
    // Arrange
    const world = listWorld([record]);
    const service = serviceOf(world, orders());

    // Act
    const page = await service.list(aCaller({ view: [S1] }), listQuery());
    await service.export(aCaller({ view: [S1] }), exportQuery());

    // Assert
    expect(page.items[0]).toMatchObject({ name: 'Sara', wilayaCode: '31', communeOns: 3101 });
    expect(world.written[0]?.rows[0]?.slice(0, 4)).toEqual(['Sara', '0555 •• •• 11', '31', '3101']);
  });

  it('answers no contact when none of its orders is in the viewer stores, and the row to a business-wide viewer', async () => {
    // Arrange
    const world = listWorld([record]);
    const service = serviceOf(world, orders().slice(1));

    // Act
    const none = await service.list(aCaller({ view: [S1] }), listQuery());
    const all = await service.list(aCaller({ view: BOTH }), listQuery());

    // Assert
    expect(none.items[0]).toMatchObject({ name: null, wilayaCode: null, communeOns: null });
    expect(all.items[0]).toMatchObject({ name: 'Nadia', wilayaCode: '16' });
  });
});

describe('customers last order range (D4719)', () => {
  it('reads the picked days as Algiers days, the end day whole, and refuses an instant', async () => {
    // Arrange
    const world = listWorld();

    // Act
    await serviceOf(world).list(
      aCaller({ view: BOTH }),
      listQuery({ lastOrderFrom: '2026-12-01', lastOrderTo: '2026-12-01' }),
    );

    // Assert
    expect(world.queries[0]?.query.lastOrder).toEqual({
      from: new Date('2026-11-30T23:00:00.000Z'),
      before: new Date('2026-12-01T23:00:00.000Z'),
    });
    expect(world.queries[0]?.query.filter).not.toHaveProperty('lastOrderFrom');
    expect(customerListQuerySchema.safeParse({ lastOrderFrom: '2026-12-01T00:00:00Z' }).success).toBe(false);
  });
});

describe('customers ban standing (D4718)', () => {
  it('omits the standing and refuses the Blocked tab for a caller without spam view or ban authority everywhere', async () => {
    // Arrange
    const world = listWorld([aRecord({ isBanned: true })]);
    const service = serviceOf(world);
    const oneStoreSpam = aCaller({ view: BOTH, spamView: [S1], spamManage: BOTH });

    // Act
    const page = await service.list(oneStoreSpam, listQuery());
    const blocked = service.list(oneStoreSpam, listQuery({ view: 'blocked' }));
    const file = service.export(oneStoreSpam, exportQuery({ view: 'blocked' }));
    await service.export(oneStoreSpam, exportQuery());

    // Assert
    expect(page.items[0]).not.toHaveProperty('isBanned');
    expect(page.standingVisible).toBe(false);
    await expect(blocked).rejects.toBeInstanceOf(CustomerStandingForbiddenError);
    await expect(file).rejects.toBeInstanceOf(CustomerStandingForbiddenError);
    expect(world.written[0]?.rows[0]?.at(-1)).toBe('');
  });

  it('shows the standing to a spam viewer on every store and to a caller with ban authority', async () => {
    // Arrange
    const world = listWorld([aRecord({ isBanned: true })]);
    const service = serviceOf(world);

    // Act
    const viewer = await service.list(aCaller({ view: [S1], spamView: BOTH }), listQuery({ view: 'blocked' }));
    const banner = await service.list(aCaller({ view: [S1], spamManage: BOTH, viewPhone: BOTH }), listQuery());

    // Assert
    expect([viewer.items[0]?.isBanned, viewer.standingVisible]).toEqual([true, true]);
    expect(banner.items[0]?.isBanned).toBe(true);
  });
});

describe('customers export (D4708)', () => {
  it('writes the masked rows in the asked format and records the count without a buyer', async () => {
    // Arrange
    const world = listWorld([aRecord({ name: '=HYPERLINK("x")' })]);

    // Act
    const csv = await serviceOf(world).export(aCaller({ view: [S1, S2] }), exportQuery());
    const xlsx = await serviceOf(world).export(aCaller({ view: [S1, S2] }), exportQuery({ format: 'xlsx' }));

    // Assert
    expect(world.written.map((file) => file.format)).toEqual(['csv', 'xlsx']);
    expect(world.written[1]?.header[1]).toBe('phone');
    expect(world.written[1]?.rows[0]?.slice(0, 5)).toEqual(['=HYPERLINK("x")', '0555 •• •• 11', '16', '1601', 3]);
    expect([csv.file.extension, xlsx.file.contentType]).toEqual(['csv', 'type/xlsx']);
    expect(xlsx).toMatchObject({ rowCount: 1, truncated: false });
    expect(world.recorded[1]).toEqual(
      expect.objectContaining({ action: ACTIVITY_ACTIONS.CUSTOMERS_EXPORTED, diff: { rowCount: 1, truncated: false } }),
    );
    expect(JSON.stringify(world.recorded)).not.toContain('Amina');
  });

  it('records no export when the file could not be written', async () => {
    // Arrange
    const world = listWorld();
    const service = new CustomerListService({
      customers: world.customers,
      activity: world.activity,
      files: { write: () => Promise.reject(new Error('disk full')) },
      bans: buyerBansFake(),
      orders: buyerOrdersFake([]),
    });

    // Act
    const failed = service.export(aCaller({ view: BOTH }), exportQuery());

    // Assert
    await expect(failed).rejects.toThrow('disk full');
    expect(world.recorded).toEqual([]);
  });

  it('says when the cap cut the file', async () => {
    // Arrange
    const world = listWorld([aRecord()], 10_001);

    // Act
    const file = await serviceOf(world).export(aCaller({ view: [S1, S2] }), exportQuery());

    // Assert
    expect(file.truncated).toBe(true);
    expect(world.queries[0]).toMatchObject({ offset: 0, limit: 10_000 });
  });

  it('refuses a masked phone search as the list does', async () => {
    // Arrange
    const service = serviceOf(listWorld());

    // Act
    const refused = service.export(aCaller({ view: [S1] }), exportQuery({ search: '+21355' }));

    // Assert
    await expect(refused).rejects.toBeInstanceOf(CustomerPhoneSearchForbiddenError);
  });
});
