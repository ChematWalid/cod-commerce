import type { PlaceName } from '@cod/shared';
import { type PermissionKey, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderDetailService, type OrderDetailPorts } from '../../application/detail/order-detail.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type { BuyerStandingView, OrderSource } from '../../domain/ports/order-detail.port';
import type { OrderEventRow } from '../../domain/ports/order-event-store.port';
import { anEditableOrder, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const EVERYTHING: ReadonlySet<PermissionKey> = new Set([
  'orders.view',
  'orders.confirm',
  'orders.cancel',
  'orders.edit',
  'orders.discount',
]);
const SOURCE: OrderSource = { channel: 'storefront', source: 'direct', attribution: null, isMasked: false };

const codeOf = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('OrderDetailService (D4308)', () => {
  let edit: InMemoryEditPorts;
  let source: OrderSource;
  let standing: BuyerStandingView | undefined;
  let askedPhones: readonly string[];
  let commune: PlaceName | null;
  let assignmentRows: OrderEventRow[];
  let service: OrderDetailService;

  beforeEach(() => {
    assignmentRows = [];
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001', customStatusId: '5', assigneeId: null }));
    edit = new InMemoryEditPorts();
    // The engine took 200 off: goods 2,500 − 200 + 600 shipping.
    edit.order = anEditableOrder({ total: 2_900, discountTotal: 700 });
    edit.locked = {
      ...edit.locked,
      quoteDiscounts: JSON.stringify([
        { amount: 200, offerId: '501', code: 'HELLO' },
        { amount: 500, kind: 'manual' },
      ]),
    };
    source = SOURCE;
    standing = undefined;
    askedPhones = [];
    commune = { name: 'Alger Centre', arabicName: 'الجزائر الوسطى' };
    const ports: OrderDetailPorts = {
      orders,
      projection: edit,
      editor: edit,
      sources: { sourceOf: () => Promise.resolve(source) },
      variants: { namesOf: () => Promise.resolve(new Map([['7', { name: 'Blue shirt', sku: 'SH-B' }]])) },
      manual: {
        listOf: () => Promise.resolve([{ id: '90', amount: 500, note: 'Late', actorId: 42, createdAt: new Date(0) }]),
      },
      statuses: {
        find: () =>
          Promise.resolve({
            id: '5',
            kind: 'order',
            name: 'Call back',
            description: '',
            color: 'blue',
            isActive: true,
          }),
      },
      fields: {
        list: () =>
          Promise.resolve([
            {
              id: '1',
              key: 'gift_note',
              label: { ar: 'x', en: 'Gift note' },
              kind: 'text',
              options: null,
              required: true,
              active: true,
              sortOrder: 0,
            },
          ]),
      },
      values: { read: () => Promise.resolve({}), write: () => Promise.resolve() },
      comments: {
        list: () =>
          Promise.resolve([
            { id: '1', storeId: '1', codOrderId: '1001', authorId: 43, body: 'Called', createdAt: new Date(0) },
          ]),
      },
      administrators: {
        namesOf: (_scope, ids) =>
          Promise.resolve(new Map(ids.filter((id) => id !== 43).map((id) => [id, `Admin ${String(id)}`]))),
      },
      ban: {
        standingsOf: (_scope, phones) => {
          askedPhones = phones;
          return Promise.resolve(new Map(standing === undefined ? [] : [[phones[0] ?? '', standing]]));
        },
      },
      communes: { nameOf: () => Promise.resolve(commune) },
      assignments: { stateOf: () => Promise.resolve({ assignedAt: new Date(2), hops: 1, flagged: false }) },
      events: { listOf: () => Promise.resolve(assignmentRows) },
    };
    service = new OrderDetailService(ports);
  });

  it('answers the order with its money, lines, discounts, buyer, custom fields and people', async () => {
    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail).toMatchObject({
      id: '1001',
      status: 'pending',
      customStatus: { id: '5', name: 'Call back', color: 'blue' },
      pills: { delivery: 'not_shipped', payment: 'pending' },
      totals: { subtotal: 2_500, shipping: 1_100, discountTotal: 700, total: 2_900, itemCount: 1 },
      buyer: { name: 'Amina B.', phone: '+213555123456', communeName: commune },
      assigneeId: null,
      source: { channel: 'storefront' },
      customFields: { values: {}, missingFields: ['gift_note'] },
      editable: true,
      standing: null,
      capabilities: { ban: false },
    });
    expect(detail.items[0]).toMatchObject({ name: 'Blue shirt', sku: 'SH-B', quantity: 1, lineTotal: 2_500 });
    expect(detail.discounts).toEqual([
      { kind: 'offer', offerId: '501', code: 'HELLO', amount: 200 },
      { kind: 'manual', id: '90', amount: 500, note: 'Late', actorId: '42', createdAt: new Date(0) },
    ]);
    expect(detail.people).toEqual([{ id: '42', name: 'Admin 42' }]);
  });

  it('lists the actions of the caller on the order store and none beyond their permissions', async () => {
    // Act
    const full = await service.detailOf(caller, '1001', () => EVERYTHING);
    const viewer = await service.detailOf(caller, '1001', () => new Set<PermissionKey>(['orders.view']));

    // Assert
    expect(full.allowedActions).toEqual([
      'confirm',
      'cancel',
      'set_custom_status',
      'mark_spam',
      'trust_device',
      'edit',
      'discount',
    ]);
    expect(viewer.allowedActions).toEqual([]);
  });

  it('leaves the commune name out when the geo directory does not know the commune', async () => {
    // Arrange
    commune = null;

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.buyer.communeName).toBeNull();
  });

  it('hides the phone of a masked order', async () => {
    // Arrange
    source = { ...SOURCE, isMasked: true };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.buyer.phone).toBeNull();
    expect(JSON.stringify(detail)).not.toContain('555123456');
  });

  it('shows the buyer\'s standing and offers the Ban button when the plugin says the viewer may block', async () => {
    // Arrange
    standing = { isBanned: false, banReason: null, customerId: '7001', canBlock: true };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(askedPhones).toEqual(['+213555123456']);
    expect(detail.standing).toEqual({ isBanned: false, banReason: null, customerId: '7001' });
    expect(detail.capabilities).toEqual({ ban: true });
  });

  it('shows a banned buyer\'s reason, as the plugin answers it, without the Ban button', async () => {
    // Arrange
    standing = { isBanned: true, banReason: 'fake_orders', customerId: '7001', canBlock: false };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.standing).toEqual({ isBanned: true, banReason: 'fake_orders', customerId: '7001' });
    expect(detail.capabilities).toEqual({ ban: false });
  });

  it('shows a standing without the customer id nor the button to a viewer who may not block', async () => {
    // Arrange
    standing = { isBanned: true, banReason: 'abusive', customerId: null, canBlock: false };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.standing).toEqual({ isBanned: true, banReason: 'abusive', customerId: null });
    expect(detail.capabilities).toEqual({ ban: false });
  });

  it('asks nothing about the buyer of a masked order', async () => {
    // Arrange
    source = { ...SOURCE, isMasked: true };
    standing = { isBanned: true, banReason: 'abusive', customerId: '7001', canBlock: true };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(askedPhones).toEqual([]);
    expect(detail.standing).toBeNull();
    expect(detail.capabilities).toEqual({ ban: false });
  });

  it('answers how the order got its assignee, the history newest first, and names its people', async () => {
    // Arrange
    const row = (id: string, actorKind: OrderEventRow['actorKind'], actorId: number | null, payload: object) => ({
      id,
      storeId: '1',
      codOrderId: '1001',
      kind: 'assignment' as const,
      from: null,
      to: null,
      actorId,
      actorKind,
      payload: { ruleId: null, hop: null, ...payload },
      occurredAt: new Date(Number(id)),
    });
    assignmentRows = [
      row('1', 'system', null, { fromAssigneeId: null, toAssigneeId: '44', how: 'auto', reason: 'evenly' }),
      row('2', 'staff', 46, { fromAssigneeId: '44', toAssigneeId: '45', how: 'manual', reason: 'manual' }),
    ];

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.assignment).toEqual({
      how: 'manual',
      reason: 'manual',
      ruleId: null,
      hops: 1,
      flagged: false,
      assignedAt: new Date(2),
      history: [
        {
          at: new Date(2),
          fromAssigneeId: '44',
          toAssigneeId: '45',
          how: 'manual',
          reason: 'manual',
          actorKind: 'staff',
          actorId: '46',
        },
        {
          at: new Date(1),
          fromAssigneeId: null,
          toAssigneeId: '44',
          how: 'auto',
          reason: 'evenly',
          actorKind: 'system',
          actorId: null,
        },
      ],
    });
    expect(detail.people.map((person) => person.id).sort()).toEqual(['42', '44', '45', '46']);
  });

  it('answers no how or reason for an order never assigned', async () => {
    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(detail.assignment).toMatchObject({ how: null, reason: null, ruleId: null, history: [] });
  });

  it('lists assign only with orders.edit, orders.view-all and team.members.view on the store', async () => {
    // Arrange
    const manager = new Set<PermissionKey>([...EVERYTHING, 'orders.view-all', 'team.members.view']);
    const noTeam = new Set<PermissionKey>([...EVERYTHING, 'orders.view-all']);

    // Act
    const [full, withoutTeam] = await Promise.all([
      service.detailOf(caller, '1001', () => manager),
      service.detailOf(caller, '1001', () => noTeam),
    ]);

    // Assert
    expect(full.allowedActions).toContain('assign');
    expect(withoutTeam.allowedActions).not.toContain('assign');
  });

  it('answers not found for an order outside the caller reach, and for another business', async () => {
    // Act
    const outside = await codeOf(service.detailOf({ ...caller, storeIds: ['2'] }, '1001', () => EVERYTHING));
    const foreign = await codeOf(
      service.detailOf({ scope: { businessId: toBusinessId('2') }, storeIds: ['1'] }, '1001', () => EVERYTHING),
    );

    // Assert
    expect([outside, foreign]).toEqual([C.ORDER_NOT_FOUND, C.ORDER_NOT_FOUND]);
  });
});
