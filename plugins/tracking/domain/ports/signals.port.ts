import type { CorrectedParcelEnd, ParcelEnd, ParcelEventOutcome, ParcelEventSource } from '@cod/shared';
import type { ActionEnd } from './parcel-actions.port';

/** One event being applied, as the signals name it: ids and codes only. */
export interface AppliedEventRef {
  readonly businessId: string;
  readonly parcelId: string;
  readonly source: ParcelEventSource;
}

export interface ParcelEventSignals {
  applying(event: AppliedEventRef, work: () => Promise<ParcelEventOutcome>): Promise<ParcelEventOutcome>;
}

export interface ParcelEndSignals {
  endFromHistory(parcel: Omit<AppliedEventRef, 'source'>, outcome: 'recorded' | 'unknown'): void;
}

export interface EndCorrectionSignals {
  endCorrected(parcel: AppliedEventRef & { readonly from: ParcelEnd; readonly to: CorrectedParcelEnd }): void;
}

export interface LossSignals {
  markedLost(): void;
}

export interface ReopenSignals {
  orderNotReopened(order: { readonly businessId: string; readonly codOrderId: string }): void;
}

export interface UndispatchSignals {
  undispatching(ref: { businessId: string; parcelId: string }, work: () => Promise<ActionEnd>): Promise<ActionEnd>;
}

export interface LabelSignals {
  labelling<T>(work: () => Promise<T>): Promise<T>;
  printing<T>(work: () => Promise<T>): Promise<T>;
  labelsPrinted(): void;
  labelsNotPrinted(error: unknown): void;
}
