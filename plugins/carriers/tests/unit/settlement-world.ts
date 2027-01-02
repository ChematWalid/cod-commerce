import type { CountedSinceView, SentOrder } from '@cod/shared';
import { OwnOrder } from '../../application/own-order';
import { ParcelSteps } from '../../application/parcel-steps';
import type { ParcelPatch, ParcelRecord, SentParcel } from '../../domain/parcel';
import type { BackParcelUnits, FoundParcelUnits, GoneParcelUnits } from '../../domain/ports/dispatch-origins.port';
import type { OrderFulfilments } from '../../domain/ports/dispatch-job.port';

export const NOW = new Date('2026-12-22T10:00:00Z');
export const PARCEL = {
  id: '5',
  codOrderId: '1001',
  storeId: '11',
  carrierAccountId: '9',
  reference: 'r1',
  state: 'dispatching',
  trackingNumber: null,
  foundNumber: null,
  carrierParcelId: null,
  trackingStatus: null,
  neverSentAt: null,
  neverSentBy: null,
  sentOrder: null,
  ownOrderId: null,
  handledAt: null,
  reasonDetail: null,
  fulfilmentId: '70',
  claimedUntil: null,
  callStartedAt: null,
} as unknown as ParcelRecord;

export type Opening = Awaited<ReturnType<OrderFulfilments['open']>>;
type SentAgain = Awaited<ReturnType<OrderFulfilments['openAsSent']>>;

export interface SettlementGiven {
  readonly parcels?: readonly Partial<ParcelRecord>[];
  readonly opening?: Opening | Error;
  readonly sentAgain?: SentAgain;
  readonly now?: () => Date;
  readonly sent?: SentOrder | null;
  readonly productDeleted?: boolean;
  readonly leftByHand?: boolean;
  readonly making?: Error;
  readonly countedOut?: readonly string[];
  readonly countedSince?: readonly CountedSinceView[];
}

export const SENT = { items: [], total: 900 } as unknown as SentOrder;
export const MADE = {
  codOrderId: '2001',
  orderId: '201',
  orderNumber: '#00000009',
  fulfilmentId: '90',
  shortVariantIds: ['2'],
};

export class NumberTaken extends Error {}

const byNewest = (left: ParcelRecord, right: ParcelRecord): number => (BigInt(left.id) < BigInt(right.id) ? 1 : -1);

export function settlementWorld({
  parcels = [{}],
  opening = { kind: 'opened', fulfilmentId: '70' },
  sentAgain = { kind: 'opened', fulfilmentId: '70' },
  now = () => NOW,
  sent = null,
  productDeleted = false,
  making,
  countedOut = [],
  countedSince = [],
}: SettlementGiven = {}) {
  const rows = new Map(parcels.map((row) => ({ ...PARCEL, ...row })).map((row) => [row.id, row]));
  const steps: string[] = [];
  const patches: ParcelPatch[] = [];
  const opened: [string | null, string | null][] = [];
  const sentFrom: (string | null)[] = [];
  const step = (name: string): Promise<void> => (steps.push(name), Promise.resolve());
  const store = {
    find: (_scope: unknown, id: string) => Promise.resolve(rows.get(id) ?? null),
    lock: (_scope: unknown, id: string) => Promise.resolve(rows.get(id) ?? null),
    update: (_scope: unknown, id: string, patch: ParcelPatch) => {
      const row = rows.get(id);
      if (row === undefined) throw new Error(`No parcel ${id}`);
      rows.set(id, { ...row, ...patch });
      patches.push(patch);
      if (patch.state === 'failed') steps.push('end');
      return Promise.resolve();
    },
    updateHeld: (_scope: unknown, id: string, lease: Date, patch: ParcelPatch) => {
      const row = rows.get(id);
      if (row?.claimedUntil?.getTime() !== lease.getTime()) return Promise.resolve(false);
      rows.set(id, { ...row, ...patch });
      return Promise.resolve(true);
    },
    accept: () => Promise.resolve('saved' as const),
    ofOrders: (_scope: unknown, orderIds: readonly string[]) =>
      Promise.resolve([...rows.values()].filter(({ codOrderId }) => orderIds.includes(codOrderId)).sort(byNewest)),
    ofTracking: (_scope: unknown, _account: string, numbers: readonly string[]) =>
      Promise.resolve([...rows.values()].filter(({ trackingNumber }) => numbers.includes(trackingNumber ?? ''))),
  };
  const kept: FoundParcelUnits[] = [];
  const gone: GoneParcelUnits[] = [];
  const back: BackParcelUnits[] = [];
  const outs: [string, string][] = [];
  const parcelSteps = new ParcelSteps({
    transactions: { run: (scope, work) => work(scope) },
    parcels: store,
    fulfilments: {
      lock: () => step('lock'),
      open: (_scope, { trackingNumber, originId }) => {
        opened.push([trackingNumber, originId]);
        return opening instanceof Error ? Promise.reject(opening) : Promise.resolve(opening);
      },
      openAsSent: async (_scope, { fulfilmentId, originId }) => {
        sentFrom.push(originId);
        await step(`as sent ${fulfilmentId}`);
        return sentAgain;
      },
      ship: (_scope, { fulfilmentId }) => step(`ship ${fulfilmentId}`),
      release: (_scope, { fulfilmentId }) => step(`release ${fulfilmentId}`),
    },
    origins: {
      originOf: (_scope, { id }) => Promise.resolve(`origin of ${id}`),
      keepCounted: (_scope, found) => (kept.push(found), Promise.resolve(countedOut)),
      goneForGood: (_scope, units) => Promise.resolve(void gone.push(units)),
      countedSince: () => Promise.resolve(countedSince),
      backOnShelf: (_scope, units) => {
        const said = units.wereBackAtCount;
        if (said.length !== countedSince.length)
          return Promise.resolve({ kind: 'countedSince', products: countedSince });
        back.push(units);
        const products = said.map(({ wasBack }, index) => ({ name: countedSince[index]?.name ?? '', wasBack }));
        return Promise.resolve({ kind: 'settled', products });
      },
      wentOut: (_scope, { parcelId, fulfilmentId }) => Promise.resolve(void outs.push([parcelId, fulfilmentId])),
    },
    announcer: { dispatched: async () => (await step('announce'), { heldIn: null }) },
    now,
  });
  const remembered: string[] = [];
  const ownOrder = new OwnOrder({
    orders: {
      lockExchanged: (_scope, { codOrderId }) => step(`lock exchanged by ${codOrderId}`),
      sentWith: () => Promise.resolve(sent),
      canMake: () => Promise.resolve(!productDeleted),
      make: async (_scope, { originalId, trackingNumber, originId }) => {
        if (making !== undefined) throw making;
        await step(`make of ${originalId} with ${trackingNumber} from ${String(originId)}`);
        return MADE;
      },
    },
    steps: parcelSteps,
    parcels: {
      insertSent: (_scope, parcel: SentParcel) => {
        const row = { ...PARCEL, ...parcel, state: 'dispatched' } as ParcelRecord;
        rows.set(row.id, row);
        return Promise.resolve(row);
      },
    },
    origins: {
      originOf: (_scope, { id }) => Promise.resolve(`origin of ${id}`),
      remember: (_scope, parcels) => {
        remembered.push(...parcels.map(({ parcelId, originId }) => `${parcelId} from ${originId}`));
        return Promise.resolve();
      },
    },
    signals: { ownOrder: (work) => work() },
    nextId: () => '900',
    isNumberTaken: (error) => error instanceof NumberTaken,
  });
  const followed: string[] = [];
  const journal = {
    followedAfterHand: (_scope: unknown, { codOrderId }: { readonly codOrderId: string }) =>
      Promise.resolve(void followed.push(codOrderId)),
  };
  return {
    ownOrder,
    journal,
    followed,
    kept,
    gone,
    back,
    outs,
    remembered,
    parcelSteps,
    store,
    rows,
    steps,
    patches,
    opened,
    sentFrom,
  };
}
