import type { ReturnLine } from '@cod/shared';
import type { GoodsBack } from './ports/return-stock.port';

export function foundUnitsOf(
  lines: readonly Pick<ReturnLine, 'variantId' | 'missingQty'>[],
  goodsBack: readonly Pick<GoodsBack, 'variantId' | 'missingQty' | 'writtenOffQty'>[],
): ReadonlyMap<string, number> {
  const missingAtFirst = new Map(lines.map(({ variantId, missingQty }) => [variantId, missingQty]));
  return new Map(
    goodsBack.map(({ variantId, missingQty, writtenOffQty }) => [
      variantId,
      (missingAtFirst.get(variantId) ?? 0) - missingQty - writtenOffQty,
    ]),
  );
}
