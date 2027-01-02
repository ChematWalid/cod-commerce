import { type OrderDetailAction, type PermissionKey, toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { ActionStores } from '../../api/action-stores';
import { OrderDetails } from '../../api/detail/order-details';
import type { OrderDetailService } from '../../application/detail/order-detail.service';
import type { ActionCaller } from '../../application/action-caller';
import { type ActionFlags, allowedActionsOf } from '../../domain/detail/allowed-actions';

const STORE = '1';
const FLAGS: ActionFlags = {
  hasDevice: true,
  isSpam: false,
  mergedAway: false,
  isExchange: false,
  isForFoundParcel: false,
  editReach: 'all',
  paymentEditable: true,
  takesAcceptance: false,
  hasAcceptance: false,
};

async function listedFor(member: readonly PermissionKey[]): Promise<OrderDetailAction[]> {
  const caller: ActionCaller = { scope: { businessId: toBusinessId('1') }, storeIds: [STORE] };
  const stores = {
    holdings: (_ctx: unknown, asked: readonly PermissionKey[]) =>
      Promise.resolve(new Map(asked.map((key) => [key, new Set(member.includes(key) ? [STORE] : [])]))),
    run: (_ctx: unknown, _key: PermissionKey, work: (reached: ActionCaller) => unknown) => work(caller),
  } as unknown as ActionStores;
  const detail = {
    detailOf: (_caller: unknown, _id: string, held: (storeId: string) => ReadonlySet<PermissionKey>) =>
      Promise.resolve(allowedActionsOf('Pending', held(STORE), FLAGS)),
  } as unknown as OrderDetailService;
  return (await new OrderDetails(detail, stores).detailOf(
    {} as RequestContext,
    '1001',
  )) as unknown as OrderDetailAction[];
}

describe('the keys the order page asks for', () => {
  it.each<[PermissionKey, OrderDetailAction[]]>([
    ['orders.items.edit', ['edit_items']],
    ['orders.discount', ['discount']],
    ['orders.create', ['duplicate']],
  ])('lists what a member holding %s alone may do', async (key, actions) => {
    expect(await listedFor([key])).toEqual(actions);
  });

  it('counts a second key an action needs', async () => {
    expect(await listedFor(['orders.edit', 'orders.view-all', 'team.members.view'])).toContain('assign');
    expect(await listedFor(['orders.edit', 'orders.view-all'])).not.toContain('assign');
  });
});
