import { type AdProfitsView, type ProductProfitsView, PROFIT_ROUTES as R, type WilayaProfitsView } from '@cod/shared';
import type { StoreKit, StoreRestAnswer } from '@cod/testing';
import { expect } from 'vitest';

export type Query = Readonly<Record<string, string>>;

export function viewsHttpKit({ store }: { readonly store: () => StoreKit }) {
  const asked = (route: string, query: Query): Promise<StoreRestAnswer> =>
    store().rest('GET', `${route}?${new URLSearchParams(query).toString()}`);
  const answered = async <T>(asking: Promise<StoreRestAnswer>): Promise<T> => {
    const { status, text, body } = await asking;
    expect(status, text).toBe(200);
    return body as T;
  };
  const askProducts = (query: Query) => asked(R.products, query);
  const askWilayas = (productId: string, query: Query) => asked(R.wilayas.replace(':id', productId), query);
  const askAds = (productId: string, query: Query) => asked(R.ads.replace(':id', productId), query);
  return {
    ...{ askProducts, askWilayas, askAds },
    products: (query: Query) => answered<ProductProfitsView>(askProducts(query)),
    wilayas: (productId: string, query: Query) => answered<WilayaProfitsView>(askWilayas(productId, query)),
    ads: (productId: string, query: Query) => answered<AdProfitsView>(askAds(productId, query)),
  };
}
