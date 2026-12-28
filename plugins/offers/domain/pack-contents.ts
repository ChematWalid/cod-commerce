import {
  type CartLineFacts,
  cartLineKeyOf,
  MAX_ORDER_UNITS,
  type PackedUnits,
  type PackProblem,
  type PackProblemReason,
  unitsPerVariant,
} from '@cod/shared';
import type { PackPosition, PacksByVariant } from './ports/pack-options.port';

const sumOf = (quantities: Iterable<number>): number => [...quantities].reduce((sum, quantity) => sum + quantity, 0);

function withoutPinned(
  pinned: readonly PackPosition[],
  contents: readonly PackedUnits[],
): ReadonlyMap<string, number> | null {
  const left = new Map(unitsPerVariant(contents));
  for (const { quantity, choices } of pinned) {
    for (const { variantId } of choices) {
      const units = (left.get(variantId) ?? 0) - quantity;
      if (units < 0) return null;
      left.set(variantId, units);
    }
  }
  return left;
}

export function packProblemOf(
  positions: readonly PackPosition[] | undefined,
  contents: readonly PackedUnits[] | null,
): PackProblemReason | null {
  if (positions === undefined) return contents === null ? null : 'pack-changed';
  if (positions.length === 0) return 'not-available';
  const [open, pinned] = [positions.filter(({ isOpen }) => isOpen), positions.filter(({ isOpen }) => !isOpen)];
  if (contents === null) return open.length > 0 ? 'choice-needed' : 'pack-changed';
  const left = withoutPinned(pinned, contents);
  if (left === null) return 'pack-changed';
  const picks = open.map(({ quantity, choices }) => ({
    quantity,
    units: sumOf(choices.map(({ variantId }) => left.get(variantId) ?? 0)),
  }));
  const isForeign = sumOf(picks.map(({ units }) => units)) < sumOf(left.values());
  if (isForeign || picks.some(({ quantity, units }) => units > quantity)) return 'pack-changed';
  return picks.some(({ quantity, units }) => units < quantity) ? 'choice-needed' : null;
}

export const orderUnitCountOf = (lines: readonly CartLineFacts[]): number =>
  sumOf(
    lines.map(({ quantity, contents }) => quantity * (1 + sumOf((contents ?? []).map((packed) => packed.quantity)))),
  );

export function orderSizeProblemOf(lines: readonly CartLineFacts[]): PackProblem | null {
  const crossing = lines.find((_line, index) => orderUnitCountOf(lines.slice(0, index + 1)) > MAX_ORDER_UNITS);
  return crossing === undefined ? null : { variantId: crossing.variantId, reason: 'too-many-units' };
}

export interface AcceptedContents {
  readonly variantId: string;
  readonly contents: readonly PackedUnits[];
}

export interface PackCheck {
  readonly lines: readonly CartLineFacts[];
  readonly packs: PacksByVariant;
  readonly accepted: readonly AcceptedContents[];
  readonly liveAcceptedIds: ReadonlySet<string>;
}

export function packProblemsOf({ lines, packs, accepted, liveAcceptedIds }: PackCheck): PackProblem[] {
  const acceptedKeys = new Set(accepted.map(cartLineKeyOf));
  const reasonOf = (line: CartLineFacts): PackProblemReason | null => {
    if (line.contents === null || !acceptedKeys.has(cartLineKeyOf(line))) {
      return packProblemOf(packs.get(line.variantId), line.contents);
    }
    return line.contents.every(({ variantId }) => liveAcceptedIds.has(variantId)) ? null : 'not-available';
  };
  const refused = lines.flatMap((line) => {
    const reason = reasonOf(line);
    return reason === null ? [] : [{ variantId: line.variantId, reason }];
  });
  const oversized = orderSizeProblemOf(lines);
  const problems = oversized === null ? refused : [...refused, oversized];
  return [...new Map(problems.map((problem) => [`${problem.variantId}:${problem.reason}`, problem])).values()];
}
