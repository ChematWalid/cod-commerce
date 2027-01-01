import { coreIdSchema, type StockRowProblem } from '@cod/shared';
import type { SkuHolder, StockCaller, StockProducts } from '../../domain/ports/stock-desk.port';
import type { SheetRow } from '../../domain/sheet-rows';
import type { LocationOfRow } from './sheet-locations';
import { type NamedRow, type RefusedRow, refusedRow } from './sheet-outcome';

export interface ResolvedRows {
  readonly named: readonly NamedRow[];
  readonly refused: readonly RefusedRow[];
}

type VariantIdOfRow = (row: SheetRow) => { readonly variantId: string } | { readonly problem: StockRowProblem };

export async function resolvedRowsOf(
  products: StockProducts,
  caller: StockCaller,
  rows: readonly SheetRow[],
  locationOf: LocationOfRow,
): Promise<ResolvedRows> {
  const variantIdOf = await variantIdsOf(products, caller, rows);
  const found = rows.map((row) => ({ row, ...locationOf(row), ...variantIdOf(row) }));
  const ids = found.flatMap((each) => ('variantId' in each ? [each.variantId] : []));
  const variants = await products.variantsOf(caller, [...new Set(ids)]);
  const keys = found.flatMap((each) => ('variantId' in each && !('problem' in each) ? [keyOf(each)] : []));
  const twice = new Set(keys.filter((key, index) => keys.indexOf(key) !== index));

  const named: NamedRow[] = [];
  const refused: RefusedRow[] = [];
  for (const each of found) {
    const variant = 'variantId' in each ? variants.get(each.variantId) : undefined;
    if ('problem' in each) refused.push(refusedRow(each.row, undefined, each.problem));
    else if (variant === undefined) refused.push(refusedRow(each.row, undefined, 'not-found'));
    else if (twice.has(keyOf(each))) refused.push(refusedRow(each.row, variant, 'named-twice'));
    else if (variant.isPack) refused.push(await refusedPack(products, caller, { row: each.row, variant }));
    else named.push({ row: each.row, variant, location: 'location' in each ? each.location : undefined });
  }
  return { named, refused };
}

const keyOf = (found: { readonly variantId?: string; readonly location?: { readonly id: string } }): string =>
  `${found.variantId ?? ''}@${found.location?.id ?? ''}`;

async function variantIdsOf(
  products: StockProducts,
  caller: StockCaller,
  rows: readonly SheetRow[],
): Promise<VariantIdOfRow> {
  const skus = rows.filter(({ variantId, sku }) => variantId === '' && sku !== '').map(({ sku }) => sku);
  const holders = skus.length === 0 ? new Map<string, SkuHolder>() : await products.ofSkus(caller, [...new Set(skus)]);
  return ({ variantId, sku }) => {
    if (variantId !== '') {
      return coreIdSchema.safeParse(variantId).success ? { variantId } : { problem: 'not-found' };
    }
    const holder = holders.get(sku);
    if (holder?.kind === 'one') return { variantId: holder.variantId };
    return { problem: holder?.kind === 'several' ? 'sku-ambiguous' : 'not-found' };
  };
}

const refusedPack = async (products: StockProducts, caller: StockCaller, { row, variant }: NamedRow) =>
  refusedRow(row, variant, 'pack', { products: await products.productsInPack(caller, variant.productId) });
