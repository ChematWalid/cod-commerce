import { type CarrierCapabilities, settleDoubtRequestSchema } from '@cod/shared';
import { DoubtSettlement } from '../../application/doubt-settlement';
import { ParcelDoubtViews } from '../../application/parcel-doubt-views';
import { SettleDoubtService } from '../../application/settle-doubt.service';
import type { ParcelRecord } from '../../domain/parcel';
import type { HandledByHand } from '../../domain/ports/doubt.port';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchCaller } from '../../domain/ports/order-carrier.port';
import { type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';
import { NOW, SENT, type SettlementGiven, settlementWorld } from './settlement-world';

export const ORDER_ID = '1001';
export const CALLER: DispatchCaller = { scope: SCOPE, storeIds: ['11'] };
const ITEMS = [
  { variantId: '1', label: 'Blue shawl', quantity: 2, components: [] },
  { variantId: '9', label: 'Tea set', quantity: 1, components: [{ variantId: '2', label: 'Mug', quantity: 1 }] },
];

export interface Given extends SettlementGiven {
  readonly row?: Partial<ParcelRecord>;
  readonly caller?: DispatchCaller;
  readonly kind?: DispatchFake;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly short?: readonly string[];
  readonly stillHeld?: boolean;
}

export function serviceOf({
  row,
  caller = CALLER,
  short = [],
  stillHeld = true,
  leftByHand = false,
  ...given
}: Given = {}) {
  const lost = { state: 'failed', callStartedAt: NOW, stateAt: NOW, createdAt: NOW, ...row } as const;
  const world = settlementWorld({ ...given, parcels: [lost, ...(given.parcels ?? [])] });
  const adapter = new DispatchingCarrier(given.kind ?? 'neither', given.capabilities);
  const account = { id: '9', system: adapter.system } as CarrierAccountRecord;
  const orders = {
    placesOf: (_scope: unknown, storeIds: readonly string[], ids: readonly string[]) =>
      Promise.resolve(
        storeIds.includes('11') && ids.includes(ORDER_ID) ? [{ id: ORDER_ID, storeId: '11', assigneeId: '3' }] : [],
      ),
    findForDispatch: () => Promise.resolve([{ id: ORDER_ID, items: ITEMS }] as never),
  };
  const adapters = { find: () => adapter };
  const units = {
    stillHeld: () => Promise.resolve(stillHeld),
    leftByHand: () => Promise.resolve(leftByHand),
  };
  const answered: string[] = [];
  const ended: string[] = [];
  const byHand: HandledByHand[] = [];
  const service = new SettleDoubtService<null>({
    reach: { run: (_ctx, work) => work(caller) },
    ...{ orders, adapters, parcels: world.store },
    accounts: { find: () => Promise.resolve(account) },
    doubts: new DoubtSettlement({
      ...{ steps: world.parcelSteps, parcels: world.store },
      accounts: { share: () => Promise.resolve(true) },
      units,
      ...{ ownOrder: world.ownOrder, journal: world.journal },
    }),
    views: new ParcelDoubtViews({
      accounts: { named: () => Promise.resolve({ id: '9', name: 'Main', system: adapter.system }) },
      units,
      ...{ adapters, ownOrder: world.ownOrder, steps: world.parcelSteps, now: () => NOW },
    }),
    version: { isOutdated: () => Promise.resolve(false) },
    journal: {
      answered: (_scope, _order, said) => (
        answered.push(said.answer),
        said.answer === 'handledByHand' && byHand.push(said),
        Promise.resolve()
      ),
    },
    memberOf: () => Promise.resolve(3),
    shortItems: { of: () => Promise.resolve(new Set(short)) },
    signals: {
      doubtEnded: ({ result }) => ended.push(result),
      takeoverFaulted: ({ error }) => ended.push(`fault ${error}`),
    },
    isNumberTaken: () => false,
  });
  const settle = (answer: object) =>
    service.settle(null, ORDER_ID, settleDoubtRequestSchema.parse({ parcelId: '5', ...answer }));
  return { ...world, service, settle, answered, ended, byHand };
}

export const HAS_IT = { answer: 'carrierHasIt', trackingNumber: 'T-1' } as const;

export const BY_HAND = { answer: 'handledByHand', areGoodsBack: false } as const;
export const DELETED = { stillHeld: false, sent: SENT, productDeleted: true } as const;
export const FOUND_ROW = { foundNumber: 'T-1' } as const;
