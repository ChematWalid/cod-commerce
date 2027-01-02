import { type CarrierCapabilities, ORDER_CARRIER_ERROR_CODES as C, settleDoubtRequestSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DoubtSettlement } from '../../application/doubt-settlement';
import { ParcelDoubtViews } from '../../application/parcel-doubt-views';
import { SettleDoubtService } from '../../application/settle-doubt.service';
import { TAKEOVER_WINDOW_MS } from '../../domain/constants';
import type { ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchCaller } from '../../domain/ports/order-carrier.port';
import { type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';
import { MADE, NOW, SENT, type SettlementGiven, settlementWorld } from './settlement-world';

const ORDER_ID = '1001';
const CALLER: DispatchCaller = { scope: SCOPE, storeIds: ['11'] };
const ITEMS = [
  { variantId: '1', label: 'Blue shawl', quantity: 2, components: [] },
  { variantId: '9', label: 'Tea set', quantity: 1, components: [{ variantId: '2', label: 'Mug', quantity: 1 }] },
];

interface Given extends SettlementGiven {
  readonly row?: Partial<ParcelRecord>;
  readonly caller?: DispatchCaller;
  readonly kind?: DispatchFake;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly short?: readonly string[];
  readonly stillHeld?: boolean;
}

function serviceOf({ row, caller = CALLER, short = [], stillHeld = true, leftByHand = false, ...given }: Given = {}) {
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
      ...{ adapters, ownOrder: world.ownOrder, now: () => NOW },
    }),
    version: { isOutdated: () => Promise.resolve(false) },
    journal: { answered: (_scope, _order, answer) => (answered.push(answer), Promise.resolve()) },
    shortItems: { of: () => Promise.resolve(new Set(short)) },
    signals: {
      doubtEnded: ({ result }) => ended.push(result),
      takeoverFaulted: ({ error }) => ended.push(`fault ${error}`),
    },
    isNumberTaken: () => false,
  });
  const settle = (answer: object) =>
    service.settle(null, ORDER_ID, settleDoubtRequestSchema.parse({ parcelId: '5', ...answer }));
  return { ...world, service, settle, answered, ended };
}

const HAS_IT = { answer: 'carrierHasIt', trackingNumber: 'T-1' } as const;

describe('a member answers for a parcel in doubt', () => {
  it('saves "never sent" once, and tells the second member the answer given', async () => {
    const { settle, answered, ended } = serviceOf();

    const settled = await settle({ answer: 'neverSent' });
    const second = settle({ answer: 'neverSent' });

    await expect(second).rejects.toMatchObject({ code: C.PARCEL_ANSWERED, answer: 'neverSent' });
    expect(settled).toEqual({ outcome: 'neverSent', shortItems: [], ownOrder: null });
    expect([answered, ended]).toEqual([['neverSent'], ['member']]);
  });

  it('ships the order with the number typed, and names what the shelf is short of', async () => {
    const { settle, rows, answered } = serviceOf({ short: ['1'] });

    const settled = await settle(HAS_IT);

    expect(settled).toEqual({ outcome: 'shipped', shortItems: ['Blue shawl'], ownOrder: null });
    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-1' });
    expect(answered).toEqual(['carrierHasIt']);
  });

  it('does not call short what a count had left out because the carrier had it', async () => {
    const { settle } = serviceOf({ short: ['1'], countedOut: ['1'] });

    expect(await settle(HAS_IT)).toEqual({ outcome: 'shipped', shortItems: [], ownOrder: null });
  });

  it('uses the number that was found, whatever is typed', async () => {
    const { settle, rows } = serviceOf({ row: { foundNumber: 'T-found', neverSentAt: NOW, neverSentBy: 'member' } });

    await settle(HAS_IT);

    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-found' });
  });

  it('only records the number while another parcel carries the order', async () => {
    const { settle, ended } = serviceOf({ parcels: [{ id: '6', reference: 'r2', state: 'dispatched' }] });

    expect(await settle(HAS_IT)).toEqual({ outcome: 'recorded', shortItems: [], ownOrder: null });
    expect(ended).toEqual(['not_adopted']);
  });

  it('names the order made for a parcel the first one cannot follow, and what was short, also inside a pack', async () => {
    const { settle, answered, ended } = serviceOf({ sentAgain: { kind: 'refused' }, sent: SENT });

    const settled = await settle(HAS_IT);

    const ownOrder = { id: MADE.codOrderId, orderNumber: MADE.orderNumber };
    expect(settled).toEqual({ outcome: 'ownOrder', shortItems: ['Mug'], ownOrder });
    expect([answered, ended]).toEqual([['carrierHasIt'], ['own_order']]);
  });

  it('tells who settles it again that the parcel has its own order', async () => {
    const { settle } = serviceOf({ sentAgain: { kind: 'refused' }, sent: SENT });
    await settle(HAS_IT);

    await expect(settle(HAS_IT)).rejects.toMatchObject({ code: C.PARCEL_ANSWERED, answer: 'ownOrder' });
  });

  it('still shows a found parcel whose order could not be made, reports why, and lets the next check make it', async () => {
    const found = { foundNumber: 'T-1', neverSentAt: NOW, neverSentBy: 'member', sentOrder: SENT } as const;
    const making = new TypeError('no stock level');
    const { settle, rows, ended } = serviceOf({ row: found, sentAgain: { kind: 'refused' }, sent: SENT, making });

    expect(await settle(HAS_IT)).toMatchObject({ outcome: 'ownOrderFailed' });

    expect(rows.get('5')).toMatchObject({ foundNumber: 'T-1', ownOrderId: null, neverSentAt: null });
    expect(ended).toEqual(['fault TypeError', 'not_adopted']);
  });

  it.each<[string, Given, Parameters<ReturnType<typeof serviceOf>['settle']>[0], string]>([
    ['without a number', {}, { answer: 'carrierHasIt' }, C.TRACKING_NUMBER_REQUIRED],
    [
      "without the carrier's own id where it is needed",
      { capabilities: { needsCarrierParcelId: true } },
      HAS_IT,
      C.CARRIER_PARCEL_ID_REQUIRED,
    ],
    [
      'with a number another live parcel has',
      { parcels: [{ id: '6', codOrderId: '1002', state: 'dispatched', trackingNumber: 'T-1' }] },
      HAS_IT,
      C.TRACKING_NUMBER_TAKEN,
    ],
    ['"never sent" for a found parcel', { row: { foundNumber: 'T-1' } }, { answer: 'neverSent' }, C.PARCEL_FOUND],
    ['a confirmed parcel', { row: { state: 'dispatched', trackingNumber: 'T-0' } }, HAS_IT, C.PARCEL_ANSWERED],
    [
      'a found parcel its order cannot follow',
      { row: { foundNumber: 'T-1' }, sentAgain: { kind: 'refused' } },
      HAS_IT,
      C.ORDER_CANNOT_FOLLOW,
    ],
    ["another order's parcel", { row: { codOrderId: '1002' } }, { answer: 'neverSent' }, C.PARCEL_NOT_FOUND],
    ['a member of another store', { caller: { ...CALLER, storeIds: ['12'] } }, HAS_IT, C.ORDER_NOT_FOUND],
    [
      'a member who sees assigned orders only, for another one',
      { caller: { ...CALLER, assigned: { storeIds: ['11'], administratorId: '4' } } },
      HAS_IT,
      C.ORDER_NOT_FOUND,
    ],
  ])('refuses %s, and says why', async (_name, given, request, code) => {
    const { settle, answered, ended } = serviceOf(given);

    await expect(settle(request)).rejects.toMatchObject({ code });
    expect([answered, ended]).toEqual([[], []]);
  });

  it('ships a parcel by both numbers where the carrier needs its own', async () => {
    const { settle, rows } = serviceOf({ capabilities: { needsCarrierParcelId: true } });

    await settle({ ...HAS_IT, carrierParcelId: 'M-7' });

    expect(rows.get('5')).toMatchObject({ trackingNumber: 'T-1', carrierParcelId: 'M-7' });
  });
});

describe('what a member sees of the parcels nobody confirmed', () => {
  const seen = async (given: Given) => (await serviceOf(given).service.doubts(null, ORDER_ID))[0];

  it('offers both answers for one in doubt, and says whether the carrier is still asked', async () => {
    const [asked, over, cannot] = [
      await seen({ kind: 'finds' }),
      await seen({ kind: 'finds', row: { stateAt: new Date(NOW.getTime() - TAKEOVER_WINDOW_MS) } }),
      await seen({ kind: 'neither' }),
    ];

    expect(asked).toMatchObject({
      state: 'inDoubt',
      answers: ['neverSent', 'carrierHasIt'],
      needsTrackingNumber: true,
    });
    expect([asked, over, cannot].map((view) => view?.isCarrierStillAsked)).toEqual([true, false, false]);
  });

  it.each<[string, Given, readonly string[]]>([
    ['that the order can follow', {}, ['carrierHasIt']],
    ['of an order that changed', { stillHeld: false }, []],
    ['beside a live parcel', { parcels: [{ id: '6', reference: 'r2', state: 'dispatched' }] }, []],
    ['whose order changed, when one can be made for it', { stillHeld: false, sent: SENT }, ['carrierHasIt']],
  ])('offers an answer only for a found parcel %s', async (_name, given, answers) => {
    const view = await seen({ ...given, row: { foundNumber: 'T-1' } });

    expect(view).toMatchObject({ state: 'notAdopted', foundNumber: 'T-1', answers, needsTrackingNumber: false });
  });
});

describe('what "the carrier has it" leads to', () => {
  const FOLLOWS = { leadsTo: 'thisOrder', blockedBy: null };
  const CHANGED = { stillHeld: false, sent: SENT } as const;

  it.each<[string, Given, object]>([
    ['this order while it can follow', { sent: SENT }, FOLLOWS],
    ['this order when it was marked as shipped by hand', { ...CHANGED, leftByHand: true }, FOLLOWS],
    ['an order of its own once it changed', { stillHeld: false, sent: SENT }, { leadsTo: 'ownOrder', blockedBy: null }],
    [
      'nothing yet while another parcel is being sent',
      { ...CHANGED, parcels: [{ id: '6', reference: 'r2', state: 'dispatching' }] },
      { leadsTo: null, blockedBy: 'siblingLeaving' },
    ],
    [
      'nothing once a product is deleted',
      { stillHeld: false, sent: SENT, productDeleted: true },
      { leadsTo: null, blockedBy: 'productDeleted' },
    ],
  ])('is %s', async (_name, given, expected) => {
    const [view] = await serviceOf({ ...given, row: { foundNumber: 'T-1' } }).service.doubts(null, ORDER_ID);

    expect(view).toMatchObject(expected);
  });
});

describe('whether an answer is still awaited', () => {
  const FOUND = { foundNumber: 'T-1' } as const;

  it.each<[string, Given, boolean]>([
    ['a parcel nobody confirmed', {}, true],
    ['a found parcel the order can follow', { row: FOUND }, true],
    ['a found parcel of an order that changed', { row: FOUND, stillHeld: false }, false],
    ['a found parcel said never sent before', { row: { ...FOUND, neverSentAt: NOW, neverSentBy: 'member' } }, false],
    ['a parcel said never sent', { row: { neverSentAt: NOW, neverSentBy: 'member' } }, false],
  ])('is right for %s, and what the member is offered agrees', async (_name, given, isAwaited) => {
    const { service } = serviceOf(given);

    const offered = await service.doubts(null, ORDER_ID);

    expect(await service.awaitsAnswer(SCOPE, ORDER_ID)).toBe(isAwaited);
    expect(offered.some(({ neverSentAt, answers }) => neverSentAt === null && answers.length > 0)).toBe(isAwaited);
  });
});

describe('"never sent" said while cancelling the order', () => {
  it('settles each parcel, and reports it only when told that it is committed', async () => {
    const parcels = [{ id: '6', reference: 'r2', state: 'failed', callStartedAt: NOW }] as const;
    const { service, rows, answered, ended } = serviceOf({ parcels });

    const report = await service.settleWithCancel(SCOPE, ORDER_ID, ['5', '6']);

    expect(['5', '6'].map((id) => rows.get(id)?.neverSentBy)).toEqual(['member', 'member']);
    expect([answered, ended]).toEqual([['neverSent', 'neverSent'], []]);
    report?.();
    expect(ended).toEqual(['member', 'member']);
  });

  it.each<[string, Given]>([
    ['one that was found', { row: { foundNumber: 'T-1' } }],
    ['one that was answered for', { row: { neverSentAt: NOW, neverSentBy: 'member' } }],
    ["another order's", { row: { codOrderId: '1002' } }],
  ])('says so for %s', async (_name, given) => {
    const { service, ended } = serviceOf(given);

    expect(await service.settleWithCancel(SCOPE, ORDER_ID, ['5'])).toBeNull();
    expect(ended).toEqual([]);
  });
});
