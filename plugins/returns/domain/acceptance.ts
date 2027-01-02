import { compareLockIds, returnedUnitIdOf } from '@cod/shared';
import type { ReturnRecord } from './ports/returns-store.port';
import { holdsUnits } from './return-state';
import { type ExpectedUnits, expectedOf, type OrderedUnit, type RefusedMark } from './units';

export interface AcceptancePlan {
  readonly contradicted: readonly string[];
  readonly marks: readonly RefusedMark[];
  readonly comingBack: readonly ExpectedUnits[];
}

interface PastReturns {
  readonly refusedAndBack: readonly ReturnRecord[];
  readonly handedBackBefore: readonly ReturnRecord[];
  readonly handedBackAfter: readonly ReturnRecord[];
}

type RefusedUnit = OrderedUnit & { readonly refused: number };

const heldBy = ({ items }: Pick<ReturnRecord, 'items'>, unitId: string): number =>
  items.find((units) => returnedUnitIdOf(units) === unitId)?.quantity ?? 0;

const heldByAll = (returns: readonly ReturnRecord[], unitId: string): number =>
  returns.reduce((sum, record) => sum + heldBy(record, unitId), 0);

function pastReturnsOf(returns: readonly ReturnRecord[], deliveryEndId: string | null): PastReturns {
  const oldestFirst = [...returns].sort((left, right) => compareLockIds(left.id, right.id));
  const isOfThisDelivery = ({ id }: ReturnRecord): boolean =>
    deliveryEndId === null || compareLockIds(id, deliveryEndId) > 0;
  const firstRefused = oldestFirst.find((record) => record.kind === 'refused' && isOfThisDelivery(record));
  const isBefore = ({ id }: ReturnRecord): boolean =>
    firstRefused === undefined || compareLockIds(id, firstRefused.id) < 0;
  const processed = oldestFirst.filter(({ state }) => state === 'processed');
  const handedBack = processed.filter(({ kind }) => kind === 'after-delivery');
  return {
    refusedAndBack: processed.filter(({ kind }) => kind === 'refused'),
    handedBackBefore: handedBack.filter(isBefore),
    handedBackAfter: handedBack.filter((record) => !isBefore(record)),
  };
}

function contradictedAmong(refusedAndBack: readonly ReturnRecord[], units: readonly RefusedUnit[]): string[] {
  let standing = refusedAndBack;
  const contradicted: string[] = [];
  for (const record of [...refusedAndBack].reverse()) {
    const isTooMuch = units.some(({ id, refused }) => heldBy(record, id) > 0 && heldByAll(standing, id) > refused);
    if (!isTooMuch) continue;
    standing = standing.filter(({ id }) => id !== record.id);
    contradicted.push(record.id);
  }
  return contradicted;
}

function markedOn(returns: readonly ReturnRecord[], unitId: string, refused: number): RefusedMark[] {
  let left = refused;
  return returns
    .filter((record) => heldBy(record, unitId) > 0)
    .map((record) => {
      const refusedQuantity = Math.min(left, heldBy(record, unitId));
      left -= refusedQuantity;
      return { returnId: record.id, unitId, refusedQuantity };
    });
}

const marksTotal = (marks: readonly RefusedMark[]): number =>
  marks.reduce((sum, { refusedQuantity }) => sum + refusedQuantity, 0);

function allottedOf(unit: RefusedUnit, past: PastReturns, held: readonly ReturnRecord[]) {
  const { id, quantity, refused } = unit;
  const notBack = refused - heldByAll(past.refusedAndBack, id);
  const before = markedOn(past.handedBackBefore, id, notBack);
  const unmarked = notBack - marksTotal(before);
  const comingBack = Math.min(unmarked, quantity - heldByAll(held, id));
  const after = markedOn(past.handedBackAfter, id, unmarked - comingBack);
  return { marks: [...before, ...after], comingBack: expectedOf(unit, comingBack) };
}

/** `deliveryEndId` is the end of the delivery that was accepted in part: an earlier delivery's returns say nothing of it. */
export function acceptancePlanOf(
  ordered: readonly OrderedUnit[],
  kept: ReadonlyMap<string, number>,
  returns: readonly ReturnRecord[],
  deliveryEndId: string | null,
): AcceptancePlan {
  const units = ordered.map((unit) => ({ ...unit, refused: unit.quantity - (kept.get(unit.id) ?? unit.quantity) }));
  const past = pastReturnsOf(returns, deliveryEndId);
  const contradicted = contradictedAmong(past.refusedAndBack, units);
  if (contradicted.length > 0) return { contradicted, marks: [], comingBack: [] };
  const held = returns.filter(
    (record) => holdsUnits(record) && !(record.kind === 'refused' && record.state === 'open'),
  );
  const allotted = units.map((unit) => allottedOf(unit, past, held));
  return {
    contradicted,
    marks: allotted.flatMap(({ marks }) => marks),
    comingBack: allotted.map(({ comingBack }) => comingBack).filter(({ quantity }) => quantity > 0),
  };
}
