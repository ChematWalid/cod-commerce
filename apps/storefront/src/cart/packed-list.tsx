import type { ReactNode } from 'react';
import type { CartLine } from '../client/cart-store';
import { lineTitle } from './cart-lines';
import type { PackedDisplay } from './line-display';

export interface PackedListProps {
  readonly packed: readonly PackedDisplay[];
  readonly packs?: number | undefined;
}

export function PackedList({ packed, packs }: PackedListProps): ReactNode {
  if (packed.length === 0) return null;
  return (
    <div className="packed">
      {packs === undefined ? null : <span>×{packs}</span>}
      <ul>
        {packed.map((unit, index) => (
          <li key={index}>
            {lineTitle(unit)} ×{unit.quantity}
          </li>
        ))}
      </ul>
    </div>
  );
}

export type PackedLines = Readonly<Record<string, readonly PackedListProps[]>>;

export function packedLinesOf(lines: readonly CartLine[]): PackedLines {
  const packs = lines.filter(({ packed }) => packed !== undefined);
  return Object.fromEntries(
    packs.map(({ variantId }) => {
      const same = packs.filter((line) => line.variantId === variantId);
      const lists = same.map(({ packed = [], quantity }) => ({ packed, ...(same.length > 1 && { packs: quantity }) }));
      return [variantId, lists] as const;
    }),
  );
}
