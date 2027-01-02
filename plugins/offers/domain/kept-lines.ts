import { type CartLineFacts, cartLineKeyOf, type AgreedGoods, type AgreedLine } from '@cod/shared';

export type UnsoldState = 'withdrawn' | 'gone';
export type UnsoldStates = ReadonlyMap<string, UnsoldState>;

export const NOTHING_HELD: AgreedGoods = { own: [], merged: [], addons: [] };

export interface HeldUnits {
  readonly own: number;
  readonly merged: number;
}

const MAY_KEEP: Readonly<Record<UnsoldState, (held: HeldUnits, wanted: number) => boolean>> = {
  withdrawn: ({ own, merged }, wanted) => wanted <= own + merged,
  gone: ({ own }, wanted) => wanted === own,
};

export const mayKeep = (state: UnsoldState, held: HeldUnits, wanted: number): boolean => MAY_KEEP[state](held, wanted);

function unsoldStateOf({ variantId, contents }: CartLineFacts, unsold: UnsoldStates): UnsoldState | null {
  const states = [variantId, ...(contents ?? []).map((packed) => packed.variantId)].map((id) => unsold.get(id));
  if (states.includes('gone')) return 'gone';
  return states.includes('withdrawn') ? 'withdrawn' : null;
}

function unitsByLine(lines: readonly CartLineFacts[]): ReadonlyMap<string, number> {
  const units = new Map<string, number>();
  for (const line of lines) {
    const key = cartLineKeyOf(line);
    units.set(key, (units.get(key) ?? 0) + line.quantity);
  }
  return units;
}

export type IsKept = (line: CartLineFacts) => boolean;

export function keptLinesOf(cart: readonly CartLineFacts[], held: AgreedGoods, unsold: UnsoldStates): IsKept {
  const own = unitsByLine(held.own);
  const merged = unitsByLine(held.merged);
  const wanted = unitsByLine(cart);
  return (line) => {
    const state = unsoldStateOf(line, unsold);
    if (state === null) return false;
    const key = cartLineKeyOf(line);
    return mayKeep(state, { own: own.get(key) ?? 0, merged: merged.get(key) ?? 0 }, wanted.get(key) ?? 0);
  };
}

export function lowestAgreedOf({ own, merged }: AgreedGoods): ReadonlyMap<string, AgreedLine> {
  const lowest = new Map<string, AgreedLine>();
  for (const line of [...own, ...merged]) {
    const seen = lowest.get(line.variantId);
    if (seen === undefined || line.agreedPrice < seen.agreedPrice) lowest.set(line.variantId, line);
  }
  return lowest;
}
