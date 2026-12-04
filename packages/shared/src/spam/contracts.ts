import { z } from 'zod';
import { buyerPhoneSchema } from '../phone/phone';
import type { StoreId } from '../tenancy/tenant-context';
import type { HeldDevice, HoldReason } from './gate';
import { SPAM_PROTECTION_LEVELS } from './levels';

/** Why a buyer is blocked, as the block dialog offers it (second-pass.md "Customers"). */
export const SPAM_BLOCK_REASONS = ['refused_delivery', 'fake_orders', 'abusive', 'other'] as const;

/** One of {@link SPAM_BLOCK_REASONS}. */
export type SpamBlockReason = (typeof SPAM_BLOCK_REASONS)[number];

/** Most trusted devices a business keeps (data-model.md `maxTrustedDevices`). */
export const MAX_TRUSTED_DEVICES = 50;

/** A device key: the storefront's client device id (D4516). */
export const deviceKeySchema = z.uuid();

const exactlyOne = (target: { phone?: unknown; deviceKey?: unknown }): boolean =>
  (target.phone === undefined) !== (target.deviceKey === undefined);

const banTargetShape = { phone: buyerPhoneSchema.optional(), deviceKey: deviceKeySchema.optional() };

/** `POST /orders/unban`: a phone (typed or E.164) or a device key, never both. */
export const orderUnbanBodySchema = z
  .strictObject(banTargetShape)
  .refine(exactlyOne, { message: 'name a phone or a device key' });

/** `POST /orders/ban`: the target of {@link orderUnbanBodySchema} and why. Business-wide (D4506). */
export const orderBanBodySchema = z
  .strictObject({ ...banTargetShape, reason: z.enum(SPAM_BLOCK_REASONS) })
  .refine(exactlyOne, { message: 'name a phone or a device key' });

/** A parsed ban body. */
export type OrderBanBody = z.output<typeof orderBanBodySchema>;
/** A parsed unban body. */
export type OrderUnbanBody = z.output<typeof orderUnbanBodySchema>;

const isTimeZone = (zone: string): boolean => Intl.supportedValuesOf('timeZone').includes(zone);

/** A store's spam settings as written (D4505): level, daily summary on/off, its local `HH:mm` and timezone. */
export const spamSettingsInputSchema = z.strictObject({
  level: z.enum(SPAM_PROTECTION_LEVELS),
  summaryEnabled: z.boolean(),
  summaryTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
  timezone: z.string().refine(isTimeZone, { message: 'unknown timezone' }),
});

/** Parsed spam settings. */
export type SpamSettingsInput = z.output<typeof spamSettingsInputSchema>;

/** A held submit as the held list shows it; `phone` is masked unless the caller holds `orders.spam.view-phone`. */
export interface HeldOrderView {
  readonly id: string;
  readonly storeId: StoreId;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly customer: {
    readonly name: string;
    readonly phone: string;
    readonly provinceCode: string;
    readonly townOns: string;
  };
  readonly items: readonly { readonly variantId: string; readonly quantity: number }[];
  readonly reasons: readonly HoldReason[];
  readonly device: HeldDevice | null;
}

/** A row of the business block list; a phone `value` is masked like {@link HeldOrderView}. */
export interface SpamBlockView {
  readonly id: string;
  readonly kind: 'phone' | 'device';
  readonly value: string;
  readonly reason: SpamBlockReason;
  readonly createdAt: string;
}

/** A trusted team device: never held (D4504). */
export interface TrustedDeviceView {
  readonly id: string;
  readonly deviceKey: string;
  readonly createdAt: string;
}

/** A never-hold number; `phone` masked like {@link HeldOrderView}. */
export interface AllowedPhoneView {
  readonly id: string;
  readonly phone: string;
  readonly createdAt: string;
}

/** `GET /spam/summary`: held submits per store now. */
export interface SpamSummaryView {
  readonly stores: readonly { readonly storeId: StoreId; readonly heldCount: number }[];
}
