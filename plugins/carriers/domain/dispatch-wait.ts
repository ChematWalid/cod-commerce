import { DISPATCH_GIVE_UP_MS, DISPATCH_WAIT_MS } from './constants';
import type { ParcelRecord } from './parcel';

export type WaitingParcel = Pick<ParcelRecord, 'stateAt' | 'callStartedAt'>;

export const longestWaitOf = ({ callStartedAt }: WaitingParcel): number =>
  callStartedAt === null ? DISPATCH_WAIT_MS : DISPATCH_GIVE_UP_MS;

export const hasWaited = ({ stateAt, callStartedAt }: WaitingParcel, now: Date, limitMs: number): boolean =>
  now.getTime() - Math.max(stateAt.getTime(), callStartedAt?.getTime() ?? 0) >= limitMs;
