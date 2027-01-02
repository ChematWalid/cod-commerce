import type { GivenCharge, GivenDue } from '../../../finance/tests/fakes/money-rows';
import { ORDER, type ProfitWorld, UNIT_PRICE, UNITS } from './profit-world';

export interface Moment {
  readonly now: string;
  readonly at: string;
}

type UpTo = (most: number) => number;
type Event = (world: ProfitWorld, moment: Moment, upTo: UpTo) => boolean;

const PAYOUT = UNITS * UNIT_PRICE;
const dayIn = (instant: string): string => instant.slice(0, 'YYYY-MM-DD'.length);
const standingReturn = ({ returns }: ProfitWorld) => returns.find(({ reversedAt }) => reversedAt === undefined);

const ending =
  (kind: 'delivered' | 'returned' | 'lost'): Event =>
  (world, { now, at }) => {
    if (world.end !== null) return false;
    world.end = { kind, at };
    world.ends.push({ endedAt: at, recordedAt: now });
    return true;
  };

const correctEnd: Event = (world, { now }) => {
  const told = world.ends.at(-1);
  if (world.end === null || told === undefined) return false;
  told.correctedAt = now;
  world.end = null;
  world.accepted = null;
  const covered = world.collection?.undoneAt === undefined ? world.collection?.covered?.[0] : undefined;
  if (covered !== undefined) covered.releasedAt ??= now;
  return true;
};

const acceptPart: Event = (world, { now }, upTo) => {
  if (world.end?.kind !== 'delivered') return false;
  world.accepted = 1 + upTo(UNITS - 1);
  world.acceptancesSaidAt.push(now);
  return true;
};

const takeBack: Event = (world, { now: processedAt }, upTo) => {
  if (world.end?.kind !== 'delivered' || standingReturn(world) !== undefined) return false;
  world.returns.push({ processedAt, restocked: 1, missing: upTo(1), writtenOff: 0 });
  return true;
};

const settleMissing: Event = (world, { now }) => {
  const back = standingReturn(world);
  if (back === undefined || back.missing === 0) return false;
  back.writtenOff += back.missing;
  back.missing = 0;
  back.settledAt = now;
  return true;
};

const reverseReturn: Event = (world, { now }) => {
  const back = standingReturn(world);
  if (back === undefined) return false;
  back.reversedAt = now;
  return true;
};

const fillPrice: Event = (world, { now }) => {
  if (world.unitCost !== null) return false;
  world.unitCost = 900;
  world.filledAt = now;
  return true;
};

const billReturn: Event = ({ charges }, { now: createdAt, at }) => {
  const fee: GivenCharge = { kind: 'return-fee', amount: 350, at, createdAt, order: ORDER };
  charges.push(fee);
  return true;
};

const correctFee: Event = ({ charges }, { now: createdAt }) => {
  const [fee] = charges;
  if (fee === undefined) return false;
  charges.push({ ...fee, kind: 'fee-correction', amount: -50, createdAt });
  return true;
};

const collect: Event = (world, { now: at }, upTo) => {
  if (world.collection !== null || world.end?.kind !== 'delivered') return false;
  const isUnpaid = upTo(2) === 0;
  const differences = { 'delivery-fees': -300, ...(isUnpaid ? { 'missing-parcels': -PAYOUT } : {}) };
  world.collection = { at, differences, covered: [{ order: ORDER, amount: PAYOUT, isUnpaid }] };
  return true;
};

const undoCollection: Event = ({ collection }, { now }) => {
  if (collection === null || collection.undoneAt !== undefined || collection.leftWithYou !== undefined) return false;
  collection.undoneAt = now;
  return true;
};

const leavePayout: Event = ({ collection }, { now: at }) => {
  const covered = collection?.covered?.[0];
  if (collection === null || collection.leftWithYou !== undefined) return false;
  if (covered?.releasedAt === undefined || covered.isUnpaid === true) return false;
  collection.leftWithYou = { owed: PAYOUT, corrections: [-PAYOUT], at };
  return true;
};

const paying =
  (due: 'refund' | 'compensation'): Event =>
  (world, { now: createdAt, at }) => {
    world[due].entries.push({ kind: 'payment', amount: 700, at, createdAt });
    return true;
  };

const correctingPayment =
  (due: 'refund' | 'compensation'): Event =>
  (world, { now: createdAt }) => {
    const entries: GivenDue['entries'] = world[due].entries;
    const corrects = entries.findIndex(({ kind }) => kind === 'payment');
    const payment = entries[corrects];
    if (payment === undefined) return false;
    world[due].entries.push({ ...payment, kind: 'correction', amount: 60, corrects, createdAt });
    return true;
  };

const bookRent: Event = ({ rent }, { now: createdAt, at }) => {
  rent.entries?.push({ dueOn: dayIn(at), amount: 20_000, createdAt });
  return true;
};

const correctRent: Event = ({ rent }, { now: createdAt }) => {
  const booked = rent.entries?.[0];
  if (booked === undefined) return false;
  rent.entries?.push({ ...booked, amount: -1_500, createdAt });
  return true;
};

const recategorise =
  (expense: 'rent' | 'tape'): Event =>
  (world, { now: createdAt }) => {
    const changed = world[expense];
    changed.category = `${changed.category ?? ''}-again`;
    changed.changes?.push({ kind: 'category', fromDay: changed.startsOn ?? '', createdAt });
    return true;
  };

const repriceTape: Event = ({ tape }, { now: createdAt, at }, upTo) => {
  tape.amounts?.push({ validFrom: dayIn(at), amount: 60 + upTo(100), createdAt });
  return true;
};

const DAY_MS = 86_400_000;
const endTape: Event = ({ tape }, { now: createdAt, at }) => {
  if (tape.endsOn !== undefined) return false;
  tape.endsOn = dayIn(new Date(Date.parse(at) - DAY_MS).toISOString());
  tape.changes?.push({ kind: 'ended-in-past', fromDay: dayIn(at), createdAt });
  return true;
};

const paySalary: Event = ({ costs }, { now: createdAt, at }) => {
  costs.salaries?.push({ dueOn: dayIn(at), amount: 30_000, createdAt });
  return true;
};

const spendOnAds: Event = ({ costs }, { now: createdAt, at }) => {
  costs.spends?.push({ currency: 'USD', spentOn: dayIn(at), amount: 10_050, createdAt, corrections: [] });
  return true;
};

const correctSpend: Event = ({ costs }, { now: createdAt }) => {
  const spend = costs.spends?.[0];
  if (spend === undefined) return false;
  spend.corrections?.push({ amount: -50, createdAt });
  return true;
};

const setRate: Event = ({ costs }, { now: createdAt, at }, upTo) => {
  costs.rates?.push({ validFrom: dayIn(at), dzdPer100: 24_000 + upTo(5_000), createdAt });
  return true;
};

export const EVENTS = {
  ...{ deliver: ending('delivered'), comeBack: ending('returned'), lose: ending('lost'), correctEnd, acceptPart },
  ...{ takeBack, settleMissing, reverseReturn, fillPrice, billReturn, correctFee },
  ...{ collect, undoCollection, leavePayout },
  ...{ payRefund: paying('refund'), correctRefund: correctingPayment('refund') },
  ...{ receiveCompensation: paying('compensation'), correctCompensation: correctingPayment('compensation') },
  ...{ bookRent, correctRent, recategoriseRent: recategorise('rent'), paySalary },
  ...{ repriceTape, endTape, recategoriseTape: recategorise('tape') },
  ...{ spendOnAds, correctSpend, setRate },
} as const satisfies Record<string, Event>;
export type EventName = keyof typeof EVENTS;
export const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

export const profitWorld = (upTo: UpTo): ProfitWorld => ({
  ...{ end: null, accepted: null, unitCost: upTo(1) === 0 ? null : 900, collection: null },
  ...{ ends: [], acceptancesSaidAt: [], returns: [], charges: [] },
  refund: { kind: 'buyer-refund', order: ORDER, entries: [] },
  compensation: { kind: 'carrier-compensation', order: ORDER, entries: [] },
  rent: { category: 'rent', startsOn: '2026-11-01', entries: [], changes: [] },
  tape: {
    ...{ schedule: 'per-order', category: 'packaging', startsOn: '2026-11-01', changes: [] },
    amounts: [{ validFrom: '2026-11-01', amount: 50, createdAt: '2026-11-01T10:00:00.000Z' }],
  },
  costs: {
    ...{ salaries: [], spends: [] },
    rates: [{ validFrom: '2026-11-01', dzdPer100: 24_550, createdAt: '2026-11-01T10:00:00.000Z' }],
  },
});
