import {
  type CodOrderState,
  type ParcelEventSource,
  type TenantScope,
  toBusinessId,
  type UndoneReturn,
} from '@cod/shared';
import { vi } from 'vitest';
import { ApplyParcelEventService } from '../../application/apply-parcel-event.service';
import { CorrectParcelEndService } from '../../application/correct-parcel-end.service';
import { EndCorrection } from '../../application/end-correction';
import { PartialWords } from '../../application/partial-words';
import { ParcelMover } from '../../application/parcel-mover';
import { RecordedEnds } from '../../application/recorded-ends';
import { WordAfterEnd } from '../../application/word-after-end';
import type { HandMoves } from '../../domain/hand-moves';
import type { ParcelHistoryRow, TrackedParcel } from '../../domain/ports/apply-parcel-event.port';
import type { EndCorrection as AboutReturns, SettledCorrection } from '../../domain/ports/corrected-returns.port';
import type { CorrectedStock } from '../../domain/ports/corrected-stock.port';
import type { HeardRow, NewEndCorrection, NewParcelEnd, RecordedEnd } from '../../domain/ports/parcel-ends.port';

export const SCOPE = { businessId: toBusinessId('9') };
export const NOW = new Date('2026-12-28T12:00:00Z');
export const DISPATCHED_AT = new Date('2026-12-27T10:00:00Z');
export const PARCEL: TrackedParcel = {
  id: '5',
  storeId: '2',
  codOrderId: '3',
  orderId: '4',
  carrierAccountId: '6',
  state: 'dispatched',
  trackingStatus: 'in-transit',
  fulfilmentId: '8',
  dispatchedAt: DISPATCHED_AT,
  lastEventAt: null,
  rawStatus: null,
  carrierDeletedAt: null,
  disputedAt: null,
  checksStoppedAt: null,
  lastReportedAt: null,
  reopenedAt: null,
};

export const REPORTING: HandMoves = {
  ...{ manualStatus: false, loginRefused: false, accountDeleted: false, silentDays: null },
  readsAsPartlyAccepted: () => false,
};

export const heardRow = (row: Partial<HeardRow>): HeardRow => ({
  parcelId: PARCEL.id,
  storeId: PARCEL.storeId,
  codOrderId: PARCEL.codOrderId,
  kind: 'status',
  status: null,
  rawStatus: null,
  occurredAt: DISPATCHED_AT,
  source: 'carrier',
  actorId: null,
  note: null,
  driverPhone: null,
  recordedAt: row.occurredAt ?? DISPATCHED_AT,
  ...row,
});

export const recordedEnd = (source: ParcelEventSource, end: Partial<RecordedEnd> = {}): RecordedEnd => ({
  id: '600',
  end: 'delivered',
  endedAt: new Date('2026-12-28T09:00:00Z'),
  source,
  rawStatus: source === 'carrier' ? 'Livré' : null,
  reason: null,
  stageBefore: 'in-transit',
  ...end,
});

export interface Known {
  readonly parcel?: Partial<TrackedParcel>;
  readonly carrier?: Partial<HandMoves>;
  readonly status?: CodOrderState;
  readonly isAsked?: boolean;
  readonly ends?: readonly RecordedEnd[];
  readonly corrected?: readonly string[];
  readonly correctedAt?: Date;
  readonly history?: readonly HeardRow[];
  readonly contradicted?: readonly UndoneReturn[];
  readonly isPartlyAccepted?: boolean;
  readonly silenceDays?: number;
  readonly undoing?: Awaited<ReturnType<CorrectedStock['undoing']>>;
}

type Written = Record<string, unknown>;

export function eventWorld(known: Known = {}) {
  let parcel: TrackedParcel = { ...PARCEL, ...known.parcel };
  const ends = [...(known.ends ?? [])];
  const correctedIds = new Set(known.corrected);
  const byMember = new Set(known.corrected);
  let correctedAt = correctedIds.size === 0 ? undefined : (known.correctedAt ?? NOW);
  const history = [...(known.history ?? [])];
  const done = <Args extends unknown[]>(act: (...args: Args) => void = () => undefined) =>
    vi.fn((...args: Args) => {
      act(...args);
      return Promise.resolve();
    });
  const wrote = {
    update: done((_tx: TenantScope, _id: string, patch: Partial<TrackedParcel>) => {
      parcel = { ...parcel, ...patch };
    }),
    copy: done<[TenantScope, string, Written]>(),
    finish: done(),
    takeBackEnd: done<[TenantScope, string, Written]>(),
    reopen: done(),
    claim: vi.fn(() => Promise.resolve(true)),
    append: vi.fn((_tx: TenantScope, row: ParcelHistoryRow) => {
      history.push({ ...row, recordedAt: NOW });
      return Promise.resolve(NOW);
    }),
    record: vi.fn((_tx: TenantScope, end: NewParcelEnd) => {
      const id = String(700 + ends.length);
      ends.push({ ...end, id });
      return Promise.resolve(id);
    }),
    correct: done((_tx: TenantScope, { endId, source, correctedAt: at }: NewEndCorrection) => {
      correctedAt = at;
      correctedIds.add(endId);
      if (source === 'staff') byMember.add(endId);
    }),
    statusChanged: done<[TenantScope, Written]>(),
    endCorrected: done<[TenantScope, Written]>(),
    settle: done<[TenantScope, SettledCorrection]>(),
    markedLost: done(),
    corrected: done(),
  };
  const contradictedBy = vi.fn((_tx: TenantScope, _about: AboutReturns) => Promise.resolve(known.contradicted ?? []));
  const signals = { endFromHistory: vi.fn(), endCorrected: vi.fn(), markedLost: vi.fn() };
  const locks: string[] = [];
  const now = () => NOW;
  const transactions = { run: <T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>) => work(scope) };
  const accounts = { of: () => Promise.resolve({ ...REPORTING, ...known.carrier }) };
  const { update } = wrote;
  const parcels = {
    update,
    find: () => Promise.resolve(parcel),
    ofOrders: () => Promise.resolve([parcel]),
    lock: () => {
      locks.push('parcel');
      return Promise.resolve(parcel);
    },
  };
  const { copy, finish, takeBackEnd, reopen } = wrote;
  const orders = {
    ...{ copy, finish, takeBackEnd, reopen },
    statusOf: () => Promise.resolve(known.status ?? 'Shipped'),
    lockWithOriginals: () => {
      locks.push('order');
      return Promise.resolve();
    },
  };
  const { claim, append, record, correct, statusChanged, endCorrected, settle } = wrote;
  const heard = {
    ...{ claim, append },
    inOrderHeard: () => Promise.resolve(history),
    wordsOf: () => Promise.resolve(history.filter(({ source }) => source === 'carrier')),
    lastSaidAt: vi.fn(() => {
      const said = history.filter(({ source, kind }) => source === 'carrier' && kind === 'status');
      const times = said.map(({ occurredAt }) => occurredAt.getTime());
      return Promise.resolve(times.length === 0 ? null : new Date(Math.max(...times)));
    }),
  };
  const recorded = {
    ...{ record, correct },
    presentOf: () => Promise.resolve(ends.find(({ id }) => !correctedIds.has(id)) ?? null),
    memberOverruledCarrier: () =>
      Promise.resolve(ends.some(({ id, source }) => source === 'carrier' && byMember.has(id))),
    lastCorrectedAt: () =>
      Promise.resolve(new Map(correctedAt === undefined ? [] : [[parcel.id, correctedAt] as const])),
    correctedWithWord: (_tx: TenantScope, _id: string, word: string) =>
      Promise.resolve(ends.findLast(({ id, rawStatus }) => correctedIds.has(id) && rawStatus === word) ?? null),
  };
  const events = { statusChanged, endCorrected };
  const activity = { markedLost: wrote.markedLost, corrected: wrote.corrected };
  const needsPerson = () => Promise.resolve(known.isPartlyAccepted ?? false);
  const returns = { contradictedBy, needsPerson, settle };
  const recordedEnds = new RecordedEnds({ ends: recorded, history: heard, orders, signals });
  const written = { parcels, orders, history: heard, ends: recorded, events, activity, signals };
  const mover = new ParcelMover(written);
  const corrections = new EndCorrection({ ...written, returns, now }, mover);
  const partialWords = new PartialWords({ history: heard, ends: recorded });
  const afterEnd = new WordAfterEnd(
    { parcels, accounts, orders, history: heard, recordedEnds, ends: recorded, returns, partialWords },
    corrections,
  );
  const service = new ApplyParcelEventService({
    ...{ transactions, parcels, accounts, orders, history: heard, ends: recorded, mover, afterEnd, now },
    actions: { hasOpenChange: () => Promise.resolve(known.isAsked ?? false) },
    signals: { applying: (_ref, work) => work() },
  });
  const stock = { undoing: () => Promise.resolve(known.undoing ?? []) };
  const silence = { daysOf: () => Promise.resolve(known.silenceDays ?? 14) };
  const correcting = new CorrectParcelEndService({
    ...{
      silence,
      stock,
      transactions,
      parcels,
      orders,
      accounts,
      recordedEnds,
      returns,
      corrections,
      partialWords,
      now,
    },
  });
  return {
    service,
    correcting,
    wrote,
    contradictedBy,
    lastSaidAt: heard.lastSaidAt,
    signals,
    locks,
    parcelNow: () => parcel,
    history,
  };
}

export const expectNothingWritten = ({ wrote }: ReturnType<typeof eventWorld>): string[] =>
  Object.entries(wrote).flatMap(([name, { mock }]) => (mock.calls.length > 0 && name !== 'claim' ? [name] : []));
