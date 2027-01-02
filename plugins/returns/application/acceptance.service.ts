import {
  ACCEPTANCE_ERROR_CODES as A,
  acceptanceBlockCodeOf,
  type ClearAcceptanceBody,
  type PermissionKey,
  type RecordAcceptanceBody,
  type RecordedAcceptance,
} from '@cod/shared';
import { asksOf, everythingOf, repeatsWhatStands, type WantedAcceptance, wantedOf } from '../domain/acceptance-rules';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import type {
  AcceptanceAction,
  AcceptanceEvents,
  AcceptanceJournal,
  AcceptanceMember,
  AcceptanceMembers,
  AcceptanceSignals,
  AcceptedOrders,
} from '../domain/ports/acceptance.port';
import type { ReturnNotes } from '../domain/ports/return-processing.port';
import type { ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { AcceptanceStandingReader, FoundOrder } from './acceptance-standing';
import type { ChangedGoods, RefusedGoods } from './refused-goods';
import type { ReturnReversal } from './return-reversal';
import type { ReturnSettlement } from './return-settlement';

export interface AcceptancePorts<Ctx> {
  readonly members: AcceptanceMembers<Ctx>;
  readonly orders: Pick<ReturnedOrders<Ctx>, 'actorOf'>;
  readonly accepted: AcceptedOrders;
  readonly notes: ReturnNotes;
  readonly journal: AcceptanceJournal;
  readonly events: AcceptanceEvents;
  readonly signals: AcceptanceSignals<Ctx>;
  readonly nextId: () => string;
  readonly now: () => Date;
}

export interface AcceptanceFlows {
  readonly standing: Pick<AcceptanceStandingReader, 'locked' | 'limitsOf'>;
  readonly goods: Pick<RefusedGoods, 'follow'>;
  readonly reversal: Pick<ReturnReversal, 'takeBackStock'>;
  readonly settlement: Pick<ReturnSettlement, 'openWaiting'>;
}

interface AskedChange {
  readonly asks: 'record' | 'undo';
  readonly seen: string | null;
  readonly reason: string | undefined;
  readonly reverseReturnIds: readonly string[];
  readonly repeats: (order: ReturnedOrder) => boolean;
  readonly wanted: (order: ReturnedOrder) => WantedAcceptance;
}

interface DecidedChange extends AskedChange {
  readonly action: AcceptanceAction;
}

type Answer = RecordedAcceptance & { readonly isUnchanged: boolean; readonly refusedUnits: number };

const KEY_OF: Readonly<Record<AcceptanceAction, PermissionKey>> = {
  record: 'orders.acceptance.record',
  correct: 'orders.acceptance.correct',
  undo: 'orders.acceptance.correct',
};

const NOTHING_CHANGED: ChangedGoods = { refusedReturnId: null, reversed: [] };

const refusedUnitsOf = ({ items }: ReturnedOrder, kept: ReadonlyMap<string, number>): number =>
  items.reduce((sum, { id, quantity }) => sum + quantity - (kept.get(id) ?? quantity), 0);

const actionOf = ({ asks }: AskedChange, { acceptanceId }: ReturnedOrder): AcceptanceAction =>
  asks === 'record' && acceptanceId !== null ? 'correct' : asks;

const standingReturnOf = ({ returns }: FoundOrder): string | null =>
  returns.find(({ kind, state }) => kind === 'refused' && state === 'open')?.id ?? null;

/** Records, corrects and takes back what a buyer kept of an order, or paid on a parcel that came back (P6.S6). */
export class AcceptanceService<Ctx> {
  constructor(
    private readonly ports: AcceptancePorts<Ctx>,
    private readonly flows: AcceptanceFlows,
  ) {}

  /** The same request again answers what stands and writes nothing (D6607). */
  record(ctx: Ctx, orderId: string, body: RecordAcceptanceBody): Promise<RecordedAcceptance> {
    return this.changed(ctx, orderId, {
      asks: 'record',
      seen: body.seen,
      reason: body.reason,
      reverseReturnIds: body.reverseReturnIds ?? [],
      repeats: (order) => repeatsWhatStands(order, body),
      wanted: (order) => wantedOf(order, body),
    });
  }

  /** The buyer took everything after all; on a parcel that came back, what they paid is open again. */
  undo(ctx: Ctx, orderId: string, body: ClearAcceptanceBody): Promise<RecordedAcceptance> {
    return this.changed(ctx, orderId, {
      asks: 'undo',
      seen: body.seen,
      reason: body.reason,
      reverseReturnIds: body.reverseReturnIds ?? [],
      repeats: ({ acceptanceId }) => acceptanceId === null,
      wanted: (order) => ({
        ...{ acceptedTotal: null, returnedCash: null, keptEverything: false, kept: everythingOf(order) },
      }),
    });
  }

  private changed(ctx: Ctx, orderId: string, asked: AskedChange): Promise<RecordedAcceptance> {
    const { members, signals } = this.ports;
    return signals.accepting(async () => {
      let action: AcceptanceAction = asked.asks;
      const decide = (order: ReturnedOrder): DecidedChange => {
        action = actionOf(asked, order);
        return { ...asked, action };
      };
      const answer = await members
        .run(ctx, (member) => this.changeAs(member, orderId, asked, decide))
        .catch((error: unknown) => {
          signals.acceptanceEnded(ctx, orderId, action, failureOf(error));
          throw error;
        });
      const { isUnchanged, refusedUnits, ...recorded } = answer;
      const outcome = isUnchanged ? 'unchanged' : 'ok';
      const { acceptanceId } = recorded;
      signals.acceptanceEnded(ctx, orderId, action, { outcome, acceptanceId, refusedUnits });
      return recorded;
    });
  }

  private async changeAs(
    member: AcceptanceMember,
    orderId: string,
    asked: AskedChange,
    decide: (order: ReturnedOrder) => DecidedChange,
  ): Promise<Answer> {
    const found = await this.flows.standing.locked(member, orderId);
    const { order } = found;
    if (asked.repeats(order)) {
      const { acceptanceId, acceptanceVersion: version } = order;
      return { acceptanceId, version, refusedReturnId: standingReturnOf(found), isUnchanged: true, refusedUnits: 0 };
    }
    const change = decide(order);
    if (asked.seen !== order.acceptanceVersion) throw new ReturnRefusalError(A.CHANGED);
    if (!member.may(KEY_OF[change.action], order.storeId)) throw new ReturnRefusalError(A.FORBIDDEN);
    if (change.action !== 'record' && asked.reason === undefined) throw new ReturnRefusalError(A.REASON);
    const { blocked, onlyEverything } = await this.flows.standing.limitsOf(member, found);
    const isTaken = blocked === null || (onlyEverything && change.wanted(order).keptEverything);
    if (!isTaken) throw new ReturnRefusalError(acceptanceBlockCodeOf(blocked));
    return this.write(member, found, change);
  }

  private async write(member: AcceptanceMember, found: FoundOrder, asked: DecidedChange): Promise<Answer> {
    const { scope } = member.caller;
    const { order } = found;
    const { kept, ...amounts } = asked.wanted(order);
    const actorId = await this.ports.orders.actorOf(scope);
    const { refusedReturnId, reversed } = await this.goodsFollow(member, found, { asked, kept, actorId });
    const at = this.ports.now();
    const changeId = this.ports.nextId();
    const acceptanceId = asked.action === 'undo' ? null : changeId;
    const standing = { acceptanceId, acceptanceVersion: changeId, ...amounts };
    await this.ports.accepted.write(scope, order.id, { ...standing, units: this.unitsOf(order, kept) });
    await this.keepReason(member, order.id, asked, at);
    const refusedUnits = refusedUnitsOf(order, kept);
    const change = { action: asked.action, changeId, order, standing, refusedUnits, actorId, at };
    await this.ports.journal.accepted(scope, change);
    await this.ports.events.accepted(scope, change);
    await this.flows.settlement.openWaiting(scope, order);
    if (reversed.length > 0) await this.flows.reversal.takeBackStock(scope, reversed, null);
    return { acceptanceId, version: changeId, refusedReturnId, isUnchanged: false, refusedUnits };
  }

  private async keepReason(
    { caller }: AcceptanceMember,
    orderId: string,
    { action, reason }: DecidedChange,
    at: Date,
  ): Promise<void> {
    if (reason === undefined) return;
    if (action === 'record') await this.ports.notes.add(caller, orderId, reason, at);
    else await this.ports.notes.addRequiredReason(caller, orderId, reason, at);
  }

  private async goodsFollow(
    { caller, may }: AcceptanceMember,
    found: FoundOrder,
    {
      asked: { reverseReturnIds },
      kept,
      actorId,
    }: { readonly asked: AskedChange; readonly kept: ReadonlyMap<string, number>; readonly actorId: number | null },
  ): Promise<ChangedGoods> {
    if (asksOf(found.order) === 'cash-only') return NOTHING_CHANGED;
    const mayReverse = may('orders.returns.reverse', found.order.storeId);
    return this.flows.goods.follow(caller.scope, found, { kept, reverseReturnIds, mayReverse, actorId });
  }

  private unitsOf({ items }: ReturnedOrder, kept: ReadonlyMap<string, number>) {
    return items.map(({ id, itemId, componentId, quantity }) => {
      const units = kept.get(id) ?? quantity;
      return { itemId, componentId, acceptedQuantity: units === quantity ? null : units };
    });
  }
}
