import type { CostProductView } from '@cod/shared';

export interface CostFor {
  readonly storeId: string;
  readonly product: { readonly id: string; readonly title: string } | null;
}

export const WHOLE_BUSINESS = 'business';
export const FOR_THE_BUSINESS: CostFor = { storeId: WHOLE_BUSINESS, product: null };

export const scopeBodyOf = ({
  storeId,
  product,
}: CostFor): { readonly storeId?: string; readonly productId?: string } =>
  storeId === WHOLE_BUSINESS ? {} : { storeId, ...(product === null ? {} : { productId: product.id }) };

export const storeIdOf = ({ storeId }: CostFor): string | undefined =>
  storeId === WHOLE_BUSINESS ? undefined : storeId;

export const foundProductsOf = (rows: readonly CostProductView[]) =>
  rows.map(({ id, name, storeId }) => ({ id, title: name, storeId }));
