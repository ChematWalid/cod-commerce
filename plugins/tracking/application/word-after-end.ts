import { isParcelEnd, type ParcelEnd, type ParcelEventOutcome, type TenantScope } from '@cod/shared';
import { saidPartlyAccepted, saysPartlyAccepted } from '../domain/partly-accepted';
import type {
  ParcelAccounts,
  ParcelHistory,
  TrackedOrders,
  TrackedParcel,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { CorrectedReturns } from '../domain/ports/corrected-returns.port';
import type { HeardOfParcel, ParcelEnds, RecordedEnd } from '../domain/ports/parcel-ends.port';
import type { EndCorrection } from './end-correction';
import { type Held, rawCopyOf, rawOf, rowOf } from './parcel-mover';
import type { RecordedEnds } from './recorded-ends';

export interface WordAfterEndPorts {
  readonly parcels: Pick<TrackedParcels, 'update'>;
  readonly accounts: ParcelAccounts;
  readonly orders: Pick<TrackedOrders, 'copy'>;
  readonly history: Pick<ParcelHistory, 'append'> & HeardOfParcel;
  readonly ends: Pick<ParcelEnds, 'memberOverruledCarrier' | 'lastCorrectedEndAt'>;
  readonly recordedEnds: Pick<RecordedEnds, 'presentOf'>;
  readonly returns: Pick<CorrectedReturns, 'contradictedBy' | 'needsPerson'>;
}

const otherEndOf = ({ parcel, input: { status } }: Held): ParcelEnd | null =>
  status !== null && isParcelEnd(status) && status !== parcel.trackingStatus ? status : null;

const saysSomething = ({ source, status, rawStatus }: Held['input']): boolean =>
  source === 'carrier' && (status !== null || rawStatus !== null);

const repeatsItsWord = ({ parcel, input }: Held): boolean =>
  input.rawStatus !== null && input.rawStatus === parcel.rawStatus;

export class WordAfterEnd {
  constructor(
    private readonly ports: WordAfterEndPorts,
    private readonly corrections: Pick<EndCorrection, 'correct'>,
  ) {}

  async hear(held: Held, at: Date): Promise<ParcelEventOutcome> {
    const { tx, parcel, input } = held;
    if (!saysSomething(input)) return 'after-terminal';
    const saidAt = await this.ports.history.lastSaidAt(tx, parcel.id);
    if (saidAt !== null && at < saidAt) {
      await this.ports.history.append(tx, rowOf(held, { status: input.status, at }, null));
      return 'after-terminal';
    }
    if (at.getTime() === saidAt?.getTime() && repeatsItsWord(held)) return 'after-terminal';
    if (await this.corrected(held)) return 'corrected';
    await this.keep(held, at);
    return 'after-terminal';
  }

  private async corrected(held: Held): Promise<boolean> {
    const to = otherEndOf(held);
    if (to === null) return false;
    const end = await this.ports.recordedEnds.presentOf(held.tx, held.parcel);
    if (end === null || !(await this.isWrong(held, end, to))) return false;
    await this.corrections.correct(held, end, { to, note: null, reverseReturnIds: [] });
    return true;
  }

  private async isWrong({ tx, parcel }: Held, { source }: RecordedEnd, to: ParcelEnd): Promise<boolean> {
    if (source !== 'staff' || (await this.ports.ends.memberOverruledCarrier(tx, parcel.id))) return false;
    const { codOrderId, storeId } = parcel;
    if (await this.ports.returns.needsPerson(tx, { codOrderId, storeId })) return false;
    if (await this.wasPartlyAccepted(tx, parcel)) return false;
    return (await this.ports.returns.contradictedBy(tx, { codOrderId, storeId, to })).length === 0;
  }

  private async wasPartlyAccepted(tx: TenantScope, { id, carrierAccountId, rawStatus }: TrackedParcel) {
    const carrier = await this.ports.accounts.of(tx, carrierAccountId);
    if (saysPartlyAccepted(carrier, rawStatus)) return true;
    const since = await this.ports.ends.lastCorrectedEndAt(tx, id);
    return saidPartlyAccepted(carrier, await this.ports.history.inOrderHeard(tx, id), since);
  }

  private async keep(held: Held, at: Date): Promise<void> {
    const { tx, parcel, input } = held;
    if (input.rawStatus === parcel.rawStatus && !this.changesTheDispute(held, at)) return;
    await this.ports.history.append(tx, rowOf(held, { status: input.status, at }, null));
    const dispute = this.changesTheDispute(held, at) ? { disputedAt: this.agrees(held) ? null : at } : {};
    await this.ports.parcels.update(tx, parcel.id, { ...rawOf(held), ...dispute, carrierDeletedAt: null });
    if (input.rawStatus !== null) await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(held));
  }

  private agrees({ parcel, input }: Held): boolean {
    return input.status === parcel.trackingStatus;
  }

  private changesTheDispute(held: Held, at: Date): boolean {
    const { parcel, input } = held;
    if (input.status === null) return false;
    if (this.agrees(held)) return parcel.disputedAt !== null;
    if (parcel.disputedAt !== null && input.rawStatus === parcel.rawStatus) return false;
    return otherEndOf(held) !== null || parcel.lastEventAt === null || at > parcel.lastEventAt;
  }
}
