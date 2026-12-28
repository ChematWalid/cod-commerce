import { isParcelEnd, type ParcelStatusEvent, toBusinessId, type TrackingStatus } from '@cod/shared';
import { PollAccountService } from '../../application/poll-account.service';
import type { PollAnswer, PollMark } from '../../domain/ports/poll.port';

export const NOW = new Date('2026-12-24T10:00:00.000Z');
export const scope = { businessId: toBusinessId('9') };
export const ACCOUNT = { accountId: '7', businessId: scope.businessId, system: 'ecotrack' };

export interface Parcel {
  readonly id: string;
  readonly trackingNumber: string;
  trackingStatus: TrackingStatus;
  readonly lastEventAt: Date | null;
  readonly failedChecks: number;
  unknownChecks: number;
}
export const parcelOf = (id: number, failedChecks = 0, unknownChecks = 0): Parcel => ({
  id: String(id),
  trackingNumber: `T-${String(id)}`,
  trackingStatus: 'to-desk',
  lastEventAt: NOW,
  failedChecks,
  unknownChecks,
});
export const UNKNOWN = { status: null, rawStatus: '', isUnknown: true } as const;
export const says = (id: number, over: Partial<ParcelStatusEvent> = {}): ParcelStatusEvent => ({
  trackingNumber: `T-${String(id)}`,
  status: 'in-transit',
  rawStatus: 'vers_wilaya',
  occurredAt: NOW.toISOString(),
  eventKey: '',
  isCurrent: true,
  ...over,
});
export const answered = (...events: ParcelStatusEvent[]): PollAnswer => ({ kind: 'answered', events });
export const secondsTo = (mark: PollMark | undefined): number | undefined =>
  mark?.nextCheckAt ? (mark.nextCheckAt.getTime() - NOW.getTime()) / 1000 : undefined;

const isOver = ({ trackingStatus, lastEventAt }: Parcel, since: Date): boolean =>
  isParcelEnd(trackingStatus) && lastEventAt !== null && lastEventAt < since;

export function world(
  parcels: Parcel[],
  answer: PollAnswer | ((asked: readonly Parcel[]) => PollAnswer),
  { poison, batch }: { poison?: string; batch?: number } = {},
) {
  const due = [...parcels];
  const marks = new Map<string, PollMark>();
  const seen: string[] = [];
  let asked = 0;
  const service = new PollAccountService<Parcel>({
    transactions: { run: (tx, work) => work(tx) },
    parcels: {
      claimDue: (_scope, _account, { limit, endedSince }) => {
        const taken = due.filter((parcel) => !isOver(parcel, endedSince)).slice(0, limit);
        for (const parcel of taken) due.splice(due.indexOf(parcel), 1);
        return Promise.resolve(taken.map((parcel) => ({ ...parcel })));
      },
      endedBefore: (_scope, _account, { limit, endedSince }) =>
        Promise.resolve(due.filter((parcel) => isOver(parcel, endedSince) && !marks.has(parcel.id)).slice(0, limit)),
      byIds: (_scope, ids) => Promise.resolve(parcels.filter(({ id }) => ids.includes(id))),
      update: (_scope, id, mark) => Promise.resolve(void marks.set(id, mark)),
      updateAll: (_scope, ids, mark) => {
        for (const id of ids) marks.set(id, mark);
        return Promise.resolve();
      },
    },
    carrier: {
      batchOf: () => batch,
      ask: (_scope, _account, named) => {
        asked += 1;
        return Promise.resolve(typeof answer === 'function' ? answer(named) : answer);
      },
    },
    events: {
      apply: (_scope, _account, events) => {
        for (const { trackingNumber, status } of events) {
          if (trackingNumber === poison) return Promise.reject(new TypeError('ours'));
          const parcel = parcels.find((candidate) => candidate.trackingNumber === trackingNumber);
          if (parcel !== undefined && status !== null) parcel.trackingStatus = status;
        }
        return Promise.resolve(events.length);
      },
    },
    signals: {
      polling: (work) => work(),
      asked: ({ result, why }) => void seen.push(`asked ${result} ${why}`),
      checked: (_system, result) => void seen.push(result),
      faulted: ({ parcelId, error }) => void seen.push(`fault ${parcelId} ${error}`),
    },
    now: () => NOW,
    random: () => 0,
  });
  return { run: () => service.run(scope, ACCOUNT), marks, seen, asked: () => asked };
}
