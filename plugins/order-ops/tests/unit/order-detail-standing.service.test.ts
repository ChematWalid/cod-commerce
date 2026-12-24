import { type PermissionKey, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderDetailService } from '../../application/detail/order-detail.service';
import type { BuyerStandingView, OrderSource } from '../../domain/ports/order-detail.port';
import { PLAIN_SOURCE as SOURCE, plainDetailPorts } from '../fakes/detail-fakes';
import { anEditableOrder, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const caller: ActionCaller = { scope: { businessId: toBusinessId('1') }, storeIds: ['1'] };
const EVERYTHING: ReadonlySet<PermissionKey> = new Set(['orders.view', 'orders.confirm', 'orders.cancel']);

describe("the order page's ban standing and capability (#525)", () => {
  let source: OrderSource;
  let standing: BuyerStandingView | undefined;
  let askedPhones: readonly string[];
  let service: OrderDetailService;

  beforeEach(() => {
    source = SOURCE;
    standing = undefined;
    askedPhones = [];
    const orders = new InMemoryOrders();
    orders.add(caller.scope, aPendingOrder('1001', { orderId: '91001', customStatusId: null, assigneeId: null }));
    const edit = new InMemoryEditPorts();
    edit.order = anEditableOrder({ total: 2_900, discountTotal: 0 });
    service = new OrderDetailService({
      ...plainDetailPorts(orders, edit),
      sources: { sourceOf: () => Promise.resolve(source) },
      ban: {
        standingsOf: (_scope, phones) => {
          askedPhones = phones;
          return Promise.resolve(new Map(standing === undefined ? [] : [[phones[0] ?? '', standing]]));
        },
      },
    });
  });

  it("shows the buyer's standing and offers the Ban button when the plugin says the viewer may block", async () => {
    // Arrange
    standing = { isBanned: false, banReason: null, customerId: '7001', canBlock: true };

    // Act
    const detail = await service.detailOf(caller, '1001', () => EVERYTHING);

    // Assert
    expect(askedPhones).toEqual(['+213555123456']);
    expect(detail.standing).toEqual({ isBanned: false, banReason: null, customerId: '7001' });
    expect(detail.capabilities).toEqual({ ban: true });
  });

  it("shows a banned buyer's reason, as the plugin answers it, without the Ban button", async () => {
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
});
