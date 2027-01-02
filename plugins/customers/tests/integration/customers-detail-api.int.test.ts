import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, CUSTOMER_NOTE_MAX_LENGTH } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUYER_ORDERS } from '../../application/ports/customer-projection.port';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { customersSuite } from './customers-api-kit';

/** The fake reader's orders, filled once the businesses exist. */
const orders: FakeBuyerOrder[] = [];
const suite = customersSuite(954, {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  fakes: [{ provide: BUYER_ORDERS, useValue: buyerOrdersFake(orders) }],
});

const PHONE = '+213555123411';
const MOVED_PHONE = '+213661000177';
const PARTLY_ACCEPTED = { total: 5_000, collected: 2_500, isPartlyAccepted: true } as const;
const FOUND = { status: 'Delivered', isForFoundParcel: true, collected: 3_000 } as const;
const fieldsOf = (body: unknown): Record<string, unknown> => body as Record<string, unknown>;
const storesOf = (body: unknown): unknown[] =>
  (fieldsOf(body)['orders'] as { items: { storeId: string }[] }).items.map((order) => order.storeId);

/** The detail and the note (P4.S7 Task 6): KPIs, order reach, masking, 404s and two businesses. */
describe('GET and PATCH /customers/:id (D4703, D4710)', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    const [s1, s2] = a.stores;
    orders.push(
      aBuyerOrder(a.businessId, s1.id, PHONE, { status: 'Delivered', ...PARTLY_ACCEPTED }),
      aBuyerOrder(a.businessId, s2.id, PHONE, { status: 'Confirmed', deliveryType: 'stopdesk' }),
      aBuyerOrder(b.businessId, b.stores[0].id, PHONE, { status: 'Returned' }),
      aBuyerOrder(a.businessId, s1.id, PHONE, { ...FOUND, id: '8899001', orderNumber: '#FOUND' }),
      aBuyerOrder(b.businessId, b.stores[0].id, PHONE, { ...FOUND, collected: 9_000 }),
    );
    const columns = { ordersCount: 2, inProgressCount: 1, deliveredCount: 1, spent: 2500 };
    ids['both'] = await suite.kit.plant({ business: a, stores: [s1, s2], phone: PHONE, columns });
    ids['s1'] = await suite.kit.plant({ business: a, stores: [s1], phone: '+213661000101' });
    ids['theirs'] = await suite.kit.plant({ business: b, stores: [b.stores[0]], phone: PHONE });
    orders.push(
      aBuyerOrder(a.businessId, s1.id, MOVED_PHONE, { name: 'Sara', wilayaCode: '31', communeOns: 3101 }),
      aBuyerOrder(a.businessId, s2.id, MOVED_PHONE, { name: 'Nadia' }),
    );
    const latest = { name: 'Nadia', wilayaCode: '16', communeOns: 1601 };
    ids['moved'] = await suite.kit.plant({ business: a, stores: [s1, s2], phone: MOVED_PHONE, columns: latest });
  });

  it('answers the owner the KPIs, both stores’ orders, the addresses and the full phone', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const answer = await suite.kit.rest('GET', `/customers/${ids['both'] ?? ''}`);

    // Assert
    expect(answer.status).toBe(200);
    expect(fieldsOf(answer.body)).toMatchObject({
      phone: PHONE,
      phoneVisible: true,
      kpis: { orders: { count: 2, inProgress: 1 }, delivered: { count: 1, of: 1, percent: 100 }, spent: 2500 },
      inProgress: { total: 1 },
      orders: { total: 2, page: 1 },
    });
    expect(fieldsOf(answer.body)['addresses']).toHaveLength(2);
  });

  it('says what of the spent cash came from a found parcel, and links it within the order reach only', async () => {
    const { a } = suite.fixtures;
    const [own, other] = a.stores;
    const foundBy = async (store: typeof own) => {
      await suite.kit.signInAsMember(a, ['orders.customers.view', 'orders.view', 'orders.view-all'], [store]);
      return fieldsOf((await suite.kit.rest('GET', `/customers/${ids['both'] ?? ''}`)).body)['foundParcels'];
    };

    const [inTheirs, elsewhere] = [await foundBy(own), await foundBy(other)];

    const figures = { amount: 3_000, count: 1 };
    expect(inTheirs).toEqual({ ...figures, orders: [{ id: '8899001', orderNumber: '#FOUND' }] });
    expect(elsewhere).toEqual({ ...figures, orders: [] });
  });

  it('shows the cash collected beside the total of a partly accepted order only (issue 811)', async () => {
    await suite.kit.asOwner(suite.fixtures.a);

    const { body } = await suite.kit.rest('GET', `/customers/${ids['both'] ?? ''}`);

    const { items } = fieldsOf(body)['orders'] as { items: Record<string, unknown>[] };
    expect(items.find(({ status }) => status === 'delivered')).toMatchObject(PARTLY_ACCEPTED);
    expect(items.find(({ status }) => status === 'confirmed')).not.toHaveProperty('collected');
  });

  it('lists only the orders of stores where the viewer sees every order, and masks the phone', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view', 'orders.view', 'orders.view-all'], [a.stores[1]]);

    // Act
    const answer = await suite.kit.rest('GET', `/customers/${ids['both'] ?? ''}`);

    // Assert
    expect(storesOf(answer.body)).toEqual([a.stores[1].id]);
    expect(fieldsOf(answer.body)).toMatchObject({ phone: '0555 •• •• 11', phoneVisible: false });
  });

  it("never shows a store-1 member the contact of the customer's store-2 order: list, detail, export (D4722)", async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view'], [a.stores[0]]);
    const id = ids['moved'] ?? '';

    // Act
    const list = await suite.kit.rest('GET', '/customers');
    const detail = await suite.kit.rest('GET', `/customers/${id}`);
    const file = new TextDecoder().decode((await suite.kit.restRaw('GET', '/customers/export')).bytes);
    await suite.kit.asOwner(a);
    const owner = await suite.kit.rest('GET', `/customers/${id}`);

    // Assert
    const item = (list.body as { items: Record<string, unknown>[] }).items.find((row) => row['id'] === id);
    expect(item).toMatchObject({ name: 'Sara', wilayaCode: '31', communeOns: 3101 });
    expect(fieldsOf(detail.body)).toMatchObject({ name: 'Sara', wilayaCode: '31', communeOns: 3101 });
    expect(file).toContain('Sara');
    expect(file).not.toContain('Nadia');
    expect(fieldsOf(owner.body)).toMatchObject({ name: 'Nadia', wilayaCode: '16' });
  });

  it('answers 404 for a customer outside the viewer’s stores, another business’s, and an id of none', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view'], [a.stores[1]]);
    const outside = await suite.kit.rest('GET', `/customers/${ids['s1'] ?? ''}`);
    await suite.kit.asOwner(a);

    // Act
    const theirs = await suite.kit.rest('GET', `/customers/${ids['theirs'] ?? ''}`);
    const malformed = await suite.kit.rest('GET', '/customers/abc');

    // Assert
    expect([outside, theirs, malformed].map((answer) => [answer.status, fieldsOf(answer.body)['code']])).toEqual([
      [404, 'customers.not-found'],
      [404, 'customers.not-found'],
      [404, 'customers.not-found'],
    ]);
  });

  it('keeps the note a manager writes, records the field only, and refuses bad text', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const path = `/customers/${ids['both'] ?? ''}`;

    // Act
    const written = await suite.kit.rest('PATCH', path, { internalNote: 'calls after 18:00' });
    const read = await suite.kit.rest('GET', path);
    const control = await suite.kit.rest('PATCH', path, { internalNote: 'a\u0007b' });
    const long = await suite.kit.rest('PATCH', path, { internalNote: 'x'.repeat(CUSTOMER_NOTE_MAX_LENGTH + 1) });
    const theirs = await suite.kit.rest('PATCH', `/customers/${ids['theirs'] ?? ''}`, { internalNote: 'x' });
    const rows = await suite.kit.activityOf(a, ACTIVITY_ACTIONS.CUSTOMER_NOTE_UPDATED);

    // Assert
    expect(written.status).toBe(200);
    expect(fieldsOf(read.body)['internalNote']).toBe('calls after 18:00');
    expect([control.status, long.status, theirs.status]).toEqual([400, 400, 404]);
    expect(rows.map((row) => row.diff)).toEqual([{ changedFields: ['internalNote'] }]);
  });

  it('refuses the note to a viewer without orders.customers.manage', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view']);

    // Act
    const answer = await suite.kit.rest('PATCH', `/customers/${ids['both'] ?? ''}`, { internalNote: 'x' });

    // Assert
    expect(answer.status).toBe(403);
  });
});
