import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { ATTRIBUTION_FIELD_MAX } from '../intake/constants';
import platforms from './ad-platforms.json';
import type { CorrectionView } from './costs';
import { type WalletCurrency, walletCurrencySchema } from './currencies';
import { amountSchema, daySchema, noteSchema, once } from './fields';
import type { MemberNamesView } from './members';

export type AdPlatform = keyof typeof platforms;

const PLATFORM_KEYS = Object.keys(platforms) as [AdPlatform, ...AdPlatform[]];

export const AD_PLATFORMS = PLATFORM_KEYS.map((key) => ({ key, ...platforms[key] }));

/** Money spent on ads on the day `spentOn`, in its currency's smallest used unit; `adId` is one of its product's ads. */
export const adSpendBodySchema = z
  .strictObject({
    platform: z.enum(PLATFORM_KEYS),
    currency: walletCurrencySchema,
    amount: amountSchema,
    spentOn: daySchema,
    storeId: idSchema.optional(),
    productId: coreIdSchema.optional(),
    adId: z.string().min(1).max(ATTRIBUTION_FIELD_MAX).optional(),
    walletId: idSchema.optional(),
    note: noteSchema.optional(),
    ...once,
  })
  .refine(({ storeId, productId }) => productId === undefined || storeId !== undefined)
  .refine(({ productId, adId }) => adId === undefined || productId !== undefined);

export const adsOfProductQuerySchema = z.strictObject({ productId: coreIdSchema });

/** An ad that brought an order of the product, under its latest campaign name. */
export interface AdOfProductView {
  readonly adId: string;
  readonly campaign: string | null;
}

/** The ads that brought a product's orders, the most orders first; `hasMore` when there are others than those listed. */
export interface AdsOfProductView {
  readonly rows: readonly AdOfProductView[];
  readonly hasMore: boolean;
}

export interface AdSpendView {
  readonly id: string;
  readonly platform: AdPlatform;
  readonly currency: WalletCurrency;
  readonly spentOn: string;
  readonly storeId: string | null;
  readonly productId: string | null;
  /** Its name, also once deleted; null for no product. */
  readonly productName: string | null;
  readonly adId: string | null;
  readonly walletId: string | null;
  readonly note: string | null;
  readonly actorId: string | null;
  readonly bookedAmount: number;
  /** `bookedAmount` with its corrections. */
  readonly amount: number;
  /** `amount` in whole DZD at the rate of its day. */
  readonly dzd: number;
  readonly corrections: readonly CorrectionView[];
}

export interface AdSpendsView {
  readonly rows: readonly AdSpendView[];
  readonly nextCursor: string | null;
  readonly members: MemberNamesView;
}
