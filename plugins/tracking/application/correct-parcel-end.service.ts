import {
  type ContradictedReturn,
  isParcelEnd,
  type TenantScope,
  TRACKING_ERROR_CODES as C,
  type UndoneReturn,
} from '@cod/shared';
import { type AskedCorrection, correctionRuleOf } from '../domain/end-correction';
import { ReturnsContradictedError, TrackingRefusalError } from '../domain/errors';
import type {
  ParcelAccounts,
  ScopedTransactions,
  TrackedOrders,
  TrackedParcel,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { CorrectedReturns } from '../domain/ports/corrected-returns.port';
import type { CorrectedStock, OrderOfStock } from '../domain/ports/corrected-stock.port';
import type { RecordedEnd } from '../domain/ports/parcel-ends.port';
import type { EndCorrection } from './end-correction';
import type { RecordedEnds } from './recorded-ends';

export interface CorrectParcelEndPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: Pick<TrackedParcels, 'lock'> & {
    ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly TrackedParcel[]>;
  };
  readonly orders: Pick<TrackedOrders, 'lock'>;
  readonly accounts: ParcelAccounts;
  readonly recordedEnds: Pick<RecordedEnds, 'presentOf'>;
  readonly returns: Pick<CorrectedReturns, 'contradictedBy'>;
  readonly corrections: Pick<EndCorrection, 'correct'>;
  readonly stock: Pick<CorrectedStock, 'countedSince'>;
  readonly silence: { daysOf(scope: TenantScope): Promise<number> };
  readonly now: () => Date;
}

const refuse = (code: ConstructorParameters<typeof TrackingRefusalError>[0]): never => {
  throw new TrackingRefusalError(code);
};

const areSame = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id) => right.includes(id));

/** A member says how a parcel really ended (D6130): decided and written under the locks of its order and itself. */
export class CorrectParcelEndService {
  constructor(private readonly ports: CorrectParcelEndPorts) {}

  /**
   * @throws {TrackingRefusalError} `end-changed` when the parcel no longer has the end the member saw or has the one
   * they say, `end-is-the-carriers`, `correction-reason-required` or `lost-date-invalid`.
   * @throws {ReturnsContradictedError} when the processed returns it says never happened are not those the member named.
   */
  correct(scope: TenantScope, asked: AskedCorrection): Promise<void> {
    return this.ports.transactions.run(scope, async (tx) => {
      const { parcel, end } = await this.locked(tx, asked);
      await this.assertAllowed(tx, parcel, { end, asked });
      const { codOrderId, storeId } = parcel;
      const { to, reason, lostAt, reverseReturnIds, actorId } = asked;
      const contradicted = await this.ports.returns.contradictedBy(tx, { codOrderId, storeId, to });
      const ids = contradicted.map(({ id }) => id);
      if (!areSame(ids, reverseReturnIds)) {
        throw new ReturnsContradictedError(await this.withCounts(tx, parcel, contradicted));
      }
      const status = null;
      const said = {
        parcelId: parcel.id,
        eventKey: end.id,
        status,
        rawStatus: null,
        source: 'staff',
        actorId,
      } as const;
      const input = { ...said, reason: to === 'lost' ? reason : null, occurredAt: lostAt ?? this.ports.now() };
      await this.ports.corrections.correct({ tx, parcel, input }, end, { to, note: reason, reverseReturnIds });
    });
  }

  private async withCounts(
    tx: TenantScope,
    { codOrderId, storeId }: OrderOfStock,
    returns: readonly UndoneReturn[],
  ): Promise<readonly ContradictedReturn[]> {
    const counted = await this.ports.stock.countedSince(tx, { codOrderId, storeId });
    return returns.map((undone) => ({
      ...undone,
      countedSince: counted
        .filter(({ returnId }) => returnId === undone.id)
        .map(({ name, bucket }) => ({ name, bucket })),
    }));
  }

  private async locked(tx: TenantScope, { codOrderId, endId, to }: AskedCorrection) {
    const found = (await this.ports.parcels.ofOrders(tx, [codOrderId])).find(({ state }) => state === 'dispatched');
    if (found === undefined) return refuse(C.END_CHANGED);
    await this.ports.orders.lock(tx, found);
    const parcel = await this.ports.parcels.lock(tx, found.id);
    if (parcel?.state !== 'dispatched' || parcel.trackingStatus === null) return refuse(C.END_CHANGED);
    const end = isParcelEnd(parcel.trackingStatus) ? await this.ports.recordedEnds.presentOf(tx, parcel) : null;
    if (end === null || end.id !== endId || end.end === to) return refuse(C.END_CHANGED);
    return { parcel, end };
  }

  private async assertAllowed(
    tx: TenantScope,
    parcel: TrackedParcel,
    { end, asked }: { readonly end: RecordedEnd; readonly asked: AskedCorrection },
  ): Promise<void> {
    const carrier = await this.ports.accounts.of(tx, parcel.carrierAccountId);
    const silence = { days: await this.ports.silence.daysOf(tx), now: this.ports.now() };
    const { right } = correctionRuleOf(end, parcel, carrier, silence);
    if (right === null) refuse(C.END_IS_THE_CARRIERS);
    if (right === 'with-reason' && asked.reason === null) refuse(C.CORRECTION_REASON_REQUIRED);
    const { dispatchedAt } = parcel;
    if (asked.lostAt !== null && dispatchedAt !== null && asked.lostAt < dispatchedAt) refuse(C.LOST_DATE_INVALID);
  }
}
