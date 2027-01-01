import { DISPATCH_GIVE_UP_MS, DISPATCH_WAIT_MS } from './constants';
import type { ParcelRecord } from './parcel';

export type WaitingParcel = Pick<ParcelRecord, 'stateAt' | 'callStartedAt'>;

const askedByThisDispatchAt = ({ stateAt, callStartedAt }: WaitingParcel): Date | null =>
  callStartedAt !== null && callStartedAt >= stateAt ? callStartedAt : null;

export const longestWaitOf = (parcel: WaitingParcel): number =>
  askedByThisDispatchAt(parcel) === null ? DISPATCH_WAIT_MS : DISPATCH_GIVE_UP_MS;

export const hasWaited = (parcel: WaitingParcel, now: Date, limitMs: number): boolean =>
  now.getTime() - (askedByThisDispatchAt(parcel) ?? parcel.stateAt).getTime() >= limitMs;

export const markOfCallAt = (now: Date, { stateAt }: Pick<ParcelRecord, 'stateAt'>): Date =>
  now >= stateAt ? now : stateAt;
