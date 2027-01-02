import type { Page } from 'playwright-core';
import { adminApi } from './store-switcher-fixtures';

interface MadeProduct {
  readonly id: string;
  readonly variants: readonly { readonly id: string; readonly optionValues: readonly string[] }[];
}

export interface ColourPack {
  readonly title: string;
  readonly shirt: string;
  readonly cap: string;
  readonly packId: string;
  readonly capId: string;
  readonly variantId: string;
  readonly red: string;
  readonly blue: string;
  readonly capVariantId: string;
  readonly productIds: readonly string[];
}

const COLOURS = ['Red', 'Blue'] as const;

export async function createProduct(page: Page, input: object): Promise<MadeProduct> {
  const { createCatalogProduct } = await adminApi<{ createCatalogProduct: { product: MadeProduct } }>(
    page,
    `mutation ($input: CreateCatalogProductInput!) {
       createCatalogProduct(input: $input) { product { id variants { id optionValues } } }
     }`,
    { input: { status: 'active', ...input } },
  );
  return createCatalogProduct.product;
}

function variantOf({ id, variants }: MadeProduct, colour?: string): string {
  const variant = variants.find(({ optionValues }) => optionValues[0] === colour);
  if (variant === undefined) throw new Error(`product ${id} has no variant ${colour ?? 'without options'}`);
  return variant.id;
}

/** A pack of the active store: one shirt in red or blue, and two caps. */
export async function createColourPack(page: Page, runId: string): Promise<ColourPack> {
  const [title, shirt, cap] = [`Duo ${runId}`, `Shirt ${runId}`, `Cap ${runId}`];
  const shirts = await createProduct(page, {
    ...{ title: shirt, price: 2_000 },
    optionGroups: [{ name: 'Color', values: COLOURS }],
  });
  const caps = await createProduct(page, { title: cap, price: 900 });
  const pack = await createProduct(page, { title, price: 2_400, type: 'pack' });
  const components = [
    { productId: shirts.id, quantity: 1 },
    { productId: caps.id, quantity: 2 },
  ];
  await adminApi(
    page,
    'mutation ($id: ID!, $input: CatalogPackInput!) { saveCatalogPack(productId: $id, input: $input) { productId } }',
    {
      id: pack.id,
      input: {
        ...{ packPricingMode: 'fixed', packFixedPrice: 2_400 },
        ...{ packVariantMode: 'per_component', packWeightMode: 'components_sum', components },
      },
    },
  );
  return {
    ...{ title, shirt, cap, packId: pack.id, capId: caps.id },
    variantId: variantOf(pack),
    red: variantOf(shirts, 'Red'),
    blue: variantOf(shirts, 'Blue'),
    capVariantId: variantOf(caps),
    productIds: [pack.id, caps.id, shirts.id],
  };
}

export const packLineOf = ({ variantId, capVariantId }: ColourPack, shirtVariantId: string) => ({
  ...{ variantId, quantity: 1 },
  contents: [
    { variantId: shirtVariantId, quantity: 1 },
    { variantId: capVariantId, quantity: 2 },
  ],
});

export async function removeColourPack(page: Page, { productIds }: ColourPack): Promise<void> {
  for (const id of productIds) await adminApi(page, 'mutation ($id: ID!) { deleteCatalogProduct(id: $id) }', { id });
}
