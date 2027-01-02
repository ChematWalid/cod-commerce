import {
  type CartLineFacts,
  cartLineKeyOf,
  type LineProblem,
  type LineProblemReason,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_ORDER_UNITS,
  MAX_SENT_PACKED_PRODUCTS,
  type PackedUnits,
  type SentCartLine,
  unitsPerVariant,
} from '@cod/shared';
import type { IsKept } from './kept-lines';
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
): LineProblemReason | null {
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

const unitsOfLine = ({ quantity, contents }: CartLineFacts): number =>
  quantity * (1 + sumOf((contents ?? []).map((packed) => packed.quantity)));

export interface SentLine extends CartLineFacts {
  readonly line?: number;
}

export function orderSizeProblemOf(lines: readonly SentLine[]): LineProblem | null {
  const counted = new Set<string>();
  let [units, sent, products] = [0, 0, 0];
  for (const sentLine of lines) {
    const { variantId, contents, line } = sentLine;
    units += unitsOfLine(sentLine);
    if (units > MAX_ORDER_UNITS) return { variantId, reason: 'too-many-units', line };
    if (contents === null) continue;
    sent += contents.length;
    if (sent > MAX_SENT_PACKED_PRODUCTS) return { variantId, reason: 'too-many-products', line };
    const key = cartLineKeyOf(sentLine);
    if (!counted.has(key)) products += contents.length;
    counted.add(key);
    if (products > MAX_ORDER_PACKED_PRODUCTS) return { variantId, reason: 'too-many-products', line };
  }
  return null;
}

export interface AcceptedContents {
  readonly variantId: string;
  readonly contents: readonly PackedUnits[];
}

export const contentsHeldBy = (lines: readonly SentCartLine[]): AcceptedContents[] =>
  lines.flatMap(({ variantId, contents }) => (contents ? [{ variantId, contents }] : []));

export interface PackCheck {
  readonly lines: readonly SentLine[];
  readonly packs: PacksByVariant;
  readonly accepted: readonly AcceptedContents[];
  readonly liveAcceptedIds: ReadonlySet<string>;
  readonly isKept: IsKept;
}

export function packProblemsOf({ lines, packs, accepted, liveAcceptedIds, isKept }: PackCheck): LineProblem[] {
  const oversized = orderSizeProblemOf(lines);
  if (oversized !== null) return [oversized];
  const acceptedKeys = new Set(accepted.map(cartLineKeyOf));
  const reasonOf = (line: CartLineFacts): LineProblemReason | null => {
    if (isKept(line)) return null;
    const problemToday = packProblemOf(packs.get(line.variantId), line.contents);
    if (line.contents === null || !acceptedKeys.has(cartLineKeyOf(line))) return problemToday;
    const isLive = line.contents.every(({ variantId }) => liveAcceptedIds.has(variantId));
    return isLive ? null : (problemToday ?? 'not-available');
  };
  return lines.flatMap((sentLine) => {
    const reason = reasonOf(sentLine);
    const { variantId, line } = sentLine;
    return reason === null ? [] : [{ variantId, reason, line }];
  });
}
