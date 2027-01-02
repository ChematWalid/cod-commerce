import type { OptionInTheWay } from '@cod/shared';
import type { OperationContext } from '../domain/ports/operation-context';
import type { VariantRecord } from '../domain/product';
import type { StoreScope } from '../domain/store-scope';
import type { ProductPorts } from './catalog-ports';

export async function optionsInTheWay(
  { stock }: Pick<ProductPorts, 'stock'>,
  ctx: OperationContext,
  scope: StoreScope,
  leaving: readonly VariantRecord[],
): Promise<readonly OptionInTheWay[]> {
  const guard = stock.current();
  if (guard === undefined || leaving.length === 0) return [];
  const units = await guard.unitsInTheWay(
    ctx,
    scope,
    leaving.map(({ id }) => id),
  );
  return leaving.flatMap(({ id: variantId, name }) => {
    const ofVariant = units.get(variantId);
    return ofVariant === undefined ? [] : [{ variantId, name, units: ofVariant }];
  });
}

export async function optionsAnswered(
  { stock }: Pick<ProductPorts, 'stock'>,
  ctx: OperationContext,
  scope: StoreScope,
  answered: readonly VariantRecord[],
): Promise<readonly OptionInTheWay[]> {
  const variantIds = answered.map(({ id }) => id);
  const units = await stock.current()?.unitsOf(ctx, scope, variantIds);
  return answered.map(({ id: variantId, name }) => ({ variantId, name, units: units?.get(variantId) ?? [] }));
}
