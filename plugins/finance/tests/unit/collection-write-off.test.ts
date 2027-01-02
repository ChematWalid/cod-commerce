import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { Payout } from '../../application/collections/record-collection.service';
import { COLLECTOR, desk, OWNER } from '../fakes/collection-desk';
import { newRequest } from '../fakes/wallet-world';

type Change = Partial<Payout>;
const NOTE = { note: 'the courier says so' };
const short = (amount: number, ...differences: NonNullable<Payout['differences']>): Change => ({ amount, differences });
const other = (amount: number) => ({ category: 'other', amount }) as const;
const fees = (amount: number) => ({ category: 'delivery-fees', amount }) as const;
const before = (amount: number) => ({ category: 'before-tracking', amount }) as const;

const holding = (cash: number) => {
  const world = desk();
  world.deliver(cash);
  return world;
};

describe('a payout recorded by a member who may not correct what a carrier owes', () => {
  it.each<[string, Change]>([
    ['all of it arrives', {}],
    ['the carrier kept its fees', short(6_000, fees(-1_000))],
    ['a little is missing, with a note', { ...short(6_950, other(-50)), ...NOTE }],
    ['more came than expected, with a note', { ...short(7_050, other(50)), ...NOTE }],
    ['the fees are above what came in, with a note', { ...short(1_000, fees(-6_000)), ...NOTE }],
    ['as much is taken off for another reason as came in, with a note', { ...short(3_500, other(-3_500)), ...NOTE }],
  ])('is saved when %s', async (_case, change) => {
    const { recordAs, state } = holding(7_000);

    await recordAs(COLLECTOR, change);

    expect(state().held).toBe(0);
  });

  it.each<[string, Change]>([
    ['another reason', short(6_950, other(-50))],
    ['another reason that brings money', short(7_050, other(50))],
    ['fees above what came in', short(1_000, fees(-6_000))],
  ])('needs a note for %s, whoever records it', async (_case, change) => {
    for (const recorder of [COLLECTOR, OWNER]) {
      const { recordAs, saved } = holding(7_000);

      await expect(recordAs(recorder, change)).rejects.toMatchObject({ code: C.WRITE_OFF_NOTE_REQUIRED });
      expect(saved.size).toBe(0);
    }
  });

  it.each<[string, Change]>([
    ['goes into no wallet', { walletId: null }],
    ['brings nothing, for another reason', short(0, other(-7_000))],
    ['brings nothing, for its fees', short(0, fees(-7_000))],
    ['brings 1 DA, the rest for another reason', short(1, other(-6_999))],
    ['hides what is taken off behind money from before', short(6_999, other(-7_000), before(6_999))],
    ['brings nothing, and its reasons add up to nothing', short(0, other(-7_500), before(500))],
  ])('is refused with or without a note when it %s, and the owner needs only the note', async (_case, change) => {
    const { recordAs, saved, state } = holding(7_000);

    for (const note of [{}, NOTE]) {
      await expect(recordAs(COLLECTOR, { ...change, ...note })).rejects.toMatchObject({
        code: C.WRITE_OFF_NOT_ALLOWED,
      });
    }
    await expect(recordAs(OWNER, change)).rejects.toMatchObject({ code: C.WRITE_OFF_NOTE_REQUIRED });
    expect(saved.size).toBe(0);
    await recordAs(OWNER, { ...change, ...NOTE });
    expect(state().held).toBe(0);
  });

  it('judges what is left once orders were left out', async () => {
    const { deliver, recordAs } = desk();
    const left = deliver(5_000);
    deliver(2_000);

    await expect(
      recordAs(COLLECTOR, { ...short(500, other(-1_500)), ...NOTE, leaveOutOrderIds: [left] }),
    ).rejects.toMatchObject({ code: C.WRITE_OFF_NOT_ALLOWED });
  });

  it('can settle no charge that is not open to make up for the cash', async () => {
    const { deliver, owes, recordAs } = desk();
    deliver(7_000);
    owes(200);

    await expect(recordAs(COLLECTOR, { amount: 0, charges: 7_000 })).rejects.toMatchObject({
      code: C.CHARGES_OUT_OF_RANGE,
    });
  });

  it('is refused for what a carrier owes you too', async () => {
    const { owes, recordAs } = desk();
    owes(-350);

    await expect(recordAs(COLLECTOR, { ...short(0, other(-350)), ...NOTE })).rejects.toMatchObject({
      code: C.WRITE_OFF_NOT_ALLOWED,
    });
  });

  it.each([
    [2_000, 1_000],
    [3_000, 0],
  ])('is saved when return fees of %i leave %i to hand over', async (charged, received) => {
    const { deliver, owes, recordAs, state } = desk();
    deliver(1_500);
    deliver(1_500);
    for (let returned = 0; returned < 10; returned += 1) owes(charged / 10);

    await recordAs(COLLECTOR, { amount: received });

    expect(state()).toEqual({ held: 0, open: 0, wallet: received });
  });

  it('is judged again after an undo', async () => {
    const { recordAs, undo } = holding(7_000);
    const writtenOff = { ...short(0, other(-7_000)), ...NOTE };
    const { id } = await recordAs(OWNER, writtenOff);
    await undo(id);

    await expect(recordAs(COLLECTOR, writtenOff)).rejects.toMatchObject({ code: C.WRITE_OFF_NOT_ALLOWED });
  });

  it("gets the owner's payout back for the owner's own request, and writes nothing", async () => {
    const { recordAs, keyOf, carrierAccountId, saved } = holding(7_000);
    const [request, heldKey] = [newRequest(), keyOf(carrierAccountId)];
    const writtenOff = { ...short(0, other(-7_000)), ...NOTE, heldKey };
    const { id } = await recordAs(OWNER, writtenOff, request);

    expect(await recordAs(COLLECTOR, writtenOff, request)).toEqual({ id, isNew: false });
    expect(saved.size).toBe(1);
  });
});

describe('parcels a carrier will never pay', () => {
  const unpaid = (...orderIds: string[]) =>
    ({ category: 'missing-parcels', amount: -3_500 * orderIds.length, orderIds }) as const;
  const tenHeld = () => {
    const world = desk();
    return { ...world, orders: Array.from({ length: 10 }, () => world.deliver(3_500)) };
  };

  it('need a note and the permission when they are worth more than the money that comes in', async () => {
    const { recordAs, orders, saved } = tenHeld();
    const change = short(3_500, unpaid(...orders.slice(1)));

    await expect(recordAs(COLLECTOR, { ...change, ...NOTE })).rejects.toMatchObject({ code: C.WRITE_OFF_NOT_ALLOWED });
    await expect(recordAs(OWNER, change)).rejects.toMatchObject({ code: C.WRITE_OFF_NOTE_REQUIRED });
    expect(saved.size).toBe(0);
  });

  it('can be left out instead, and are still owed', async () => {
    const { recordAs, orders, state } = tenHeld();

    await recordAs(COLLECTOR, { amount: 3_500, leaveOutOrderIds: orders.slice(1) });

    expect(state()).toMatchObject({ held: 9, wallet: 3_500 });
  });

  it('need neither when they are worth no more than it, in one payout or in several', async () => {
    const { recordAs, deliver, state } = desk();
    for (let payout = 0; payout < 3; payout += 1) {
      const [lost] = Array.from({ length: 10 }, () => deliver(3_500));

      await recordAs(COLLECTOR, short(31_500, unpaid(lost ?? '')));
    }

    expect(state()).toMatchObject({ held: 0, wallet: 94_500 });
  });

  it('count together with another reason', async () => {
    const { recordAs, deliver } = desk();
    const lost = deliver(3_500);
    deliver(6_500);

    await expect(recordAs(COLLECTOR, { ...short(4_000, unpaid(lost), other(-2_500)), ...NOTE })).rejects.toMatchObject({
      code: C.WRITE_OFF_NOT_ALLOWED,
    });
  });

  it('are judged while typing too', async () => {
    const { preview, orders } = tenHeld();
    const typed = { amount: 3_500, unpaidOrderIds: orders.slice(1) };

    expect(await preview(typed, COLLECTOR)).toMatchObject({ needsNote: true, isAllowed: false, unexplained: 0 });
  });
});

describe('the note of a payout', () => {
  it('is in its activity entry', async () => {
    const { recordAs, wallets } = holding(7_000);

    await recordAs(OWNER, { walletId: null, ...NOTE });

    expect([wallets.activity.at(-1)?.[0], wallets.activityNotes.at(-1)]).toEqual(['collection-recorded', NOTE.note]);
  });
});

describe('a payout as typed so far', () => {
  const typing = (change: object, recorder = COLLECTOR) => holding(7_000).preview(change, recorder);

  it.each<[string, object, { needsNote: boolean; isAllowed: boolean }]>([
    ['nothing yet', {}, { needsNote: false, isAllowed: true }],
    ['into a wallet', { walletId: '7' }, { needsNote: false, isAllowed: true }],
    ['into no wallet', { walletId: null }, { needsNote: true, isAllowed: false }],
    ['another reason', { amount: 6_000, differences: [other(-100)] }, { needsNote: true, isAllowed: true }],
    ['nothing received', { amount: 0 }, { needsNote: false, isAllowed: false }],
  ])('tells at once what it needs: %s', async (_case, change, needs) => {
    expect(await typing(change)).toMatchObject(needs);
  });

  it('is allowed to who may correct what a carrier owes, and still needs the note', async () => {
    expect(await typing({ walletId: null }, OWNER)).toMatchObject({ needsNote: true, isAllowed: true });
  });
});
