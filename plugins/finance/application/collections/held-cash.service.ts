import {
  BUSINESS_TIME_ZONE,
  type CarrierCashSummaryView,
  type CarrierCashView,
  compareLockIds,
  dayOf,
  dayStartIn,
  type HeldOrdersView,
  type TenantScope,
} from '@cod/shared';
import { cashOf } from '../../domain/collections/coverage';
import { chargesBefore } from '../../domain/collections/settled-charges';
import { CarrierNotFoundError } from '../../domain/errors';
import type { CarrierRecap } from '../../domain/ports/collections.port';
import type { CarrierHeld, DisputedOrder, HeldWindow } from '../../domain/ports/held-cash.port';
import { NO_MONEY } from '../../domain/constants';
import { requireCarrier } from '../charges/charge-ports';
import { type CollectionPorts, heldViewOf } from './collection-ports';

interface SummaryFacts {
  readonly held: ReadonlyMap<string, CarrierHeld>;
  readonly open: ReadonlyMap<string, bigint>;
  readonly recaps: ReadonlyMap<string, CarrierRecap>;
  readonly disputed: readonly DisputedOrder[];
}

const byCarrier = <T extends { readonly carrierAccountId: string }>(rows: readonly T[]): ReadonlyMap<string, T> =>
  new Map(rows.map((row) => [row.carrierAccountId, row]));

const lastCollectionOf = ({ latest }: Pick<CarrierRecap, 'latest'>): CarrierCashView['lastCollection'] =>
  latest === null ? null : { ...latest, createdAt: latest.createdAt.toISOString() };

export class HeldCashService {
  constructor(private readonly ports: CollectionPorts) {}

  async summary(scope: TenantScope, now: Date): Promise<CarrierCashSummaryView> {
    const { cash, charges, collections } = this.ports;
    const today = dayStartIn(dayOf(now, BUSINESS_TIME_ZONE), BUSINESS_TIME_ZONE);
    const facts: SummaryFacts = {
      held: byCarrier(await cash.heldByCarrier(scope)),
      open: await charges.openByCarrier(scope),
      recaps: byCarrier(await collections.recapByCarrier(scope, today)),
      disputed: await cash.disputed(scope),
    };
    const ids = new Set([...facts.held.keys(), ...facts.open.keys(), ...facts.recaps.keys()]);
    const carriers: CarrierCashView[] = [];
    for (const id of [...ids].sort(compareLockIds)) carriers.push(await this.cashOfCarrier(scope, id, facts));
    return { carriers };
  }

  async orders(scope: TenantScope, carrierAccountId: string, window: HeldWindow): Promise<HeldOrdersView> {
    const { carriers, cash, charges } = this.ports;
    const { endedBefore } = window;
    await requireCarrier(carriers, scope, carrierAccountId);
    const totals = await cash.heldBy(scope, carrierAccountId, endedBefore);
    const open = await charges.open(scope, carrierAccountId);
    const settled =
      endedBefore === undefined
        ? Number(open)
        : chargesBefore(Number(await charges.openBefore(scope, carrierAccountId, endedBefore)), Number(open));
    const { held: amount, orderCount, heldKey } = heldViewOf(totals, open);
    const { orders, nextAfterId } = await cash.heldOrders(scope, carrierAccountId, window);
    const disputed = new Set((await cash.disputed(scope, carrierAccountId)).map(({ id }) => id));
    const rows = orders.map(({ id, storeId, orderNumber, amount: collected, endedAt }) => ({
      ...{ id, storeId, orderNumber, amount: collected, endedAt: endedAt.toISOString() },
      suggestLeaveOut: disputed.has(id),
    }));
    return { rows, nextCursor: nextAfterId, amount, orderCount, charges: String(settled), heldKey };
  }

  private async cashOfCarrier(scope: TenantScope, id: string, facts: SummaryFacts): Promise<CarrierCashView> {
    const account = await this.ports.carriers.named(scope, id);
    if (account === null) throw new CarrierNotFoundError();
    const open = facts.open.get(id) ?? NO_MONEY;
    const held = facts.held.get(id) ?? { ...(await this.ports.cash.heldBy(scope, id)), oldestAt: null };
    const { receivedSince, latest } = facts.recaps.get(id) ?? { receivedSince: 0, latest: null };
    const disputed = facts.disputed.filter(({ carrierAccountId }) => carrierAccountId === id);
    return {
      ...{ carrierAccountId: id, ...account, ...heldViewOf(held, open) },
      oldestAt: held.oldestAt?.toISOString() ?? null,
      disputed: { amount: String(cashOf(disputed)), orderCount: disputed.length },
      balance: String(BigInt(held.amount) - open),
      paidToday: String(receivedSince),
      lastCollection: lastCollectionOf({ latest }),
    };
  }
}
