import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { INTAKE_HOLD_REASONS } from '../intake/signals';
import { buyerPhoneSchema } from '../phone/phone';
import type { StoreId } from '../tenancy/tenant-context';
import type { HeldDevice, HoldReason, HoldUnavailableReason } from './gate';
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

/** Goods of a held submit by their name today; `label` is null for a variant the store no longer has. */
export interface HeldGoods {
  readonly variantId: string;
  readonly label: string | null;
  readonly quantity: number;
}

/** A line of a held submit; `contents` is what ONE pack of it holds, null for a line that is no pack. */
export interface HeldOrderLine extends HeldGoods {
  readonly contents: readonly HeldGoods[] | null;
}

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
  readonly items: readonly HeldOrderLine[];
  /** What the order would cost, in whole DZD. */
  readonly total: number;
  /** A `RULE` reason carries `params.ruleName` while its rule exists; a deleted rule leaves only `params.ruleId`. */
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
  /** True when the caller manages every store of the business, which blocking a device needs (it is business-wide). */
  readonly canBlock: boolean;
}

/** Longest page a spam list answers, and the page it answers when none is asked. */
export const SPAM_PAGE_MAX = 100;
export const SPAM_PAGE_DEFAULT = 50;
/** Longest buyer search a held list or discard takes. */
export const SPAM_SEARCH_MAX = 100;

/** Which held submits a list or `POST /spam/held/discard` names: one store, device or reason, a buyer search. */
export const heldFilterSchema = z.strictObject({
  storeId: idSchema.optional(),
  deviceKey: deviceKeySchema.optional(),
  reason: z.enum(INTAKE_HOLD_REASONS).optional(),
  search: z.string().trim().min(1).max(SPAM_SEARCH_MAX).optional(),
});

/** A parsed held filter. */
export type HeldFilter = z.output<typeof heldFilterSchema>;

/** A keyset page as a query string names it: `after` the last id seen, at most `limit` rows. */
const pageShape = {
  after: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(SPAM_PAGE_MAX).default(SPAM_PAGE_DEFAULT),
};

/** A keyset page of a spam list. */
export const spamPageQuerySchema = z.strictObject(pageShape);

/** `GET /spam/held`: the filter and the page. */
export const heldListQuerySchema = heldFilterSchema.extend(pageShape);

/** `GET /spam/held/devices`: one store or every store of the caller, and the page. */
export const heldDevicesQuerySchema = z.strictObject({ storeId: idSchema.optional(), ...pageShape });

/** A parsed spam page. */
export type SpamPageQuery = z.output<typeof spamPageQuerySchema>;
/** A parsed held list query. */
export type HeldListQuery = z.output<typeof heldListQuerySchema>;
/** A parsed devices query. */
export type HeldDevicesQuery = z.output<typeof heldDevicesQuerySchema>;

/** `POST /spam/held/discard-and-block`: discard a device's held submits and block it business-wide. */
export const discardAndBlockBodySchema = z.strictObject({
  deviceKey: deviceKeySchema,
  reason: z.enum(SPAM_BLOCK_REASONS).default('fake_orders'),
});

/** A parsed discard-and-block body. */
export type DiscardAndBlockBody = z.output<typeof discardAndBlockBodySchema>;

/** A page of a spam list, newest first; `nextAfter` is the `after` of the next page, null on the last. */
export interface SpamPage<T> {
  readonly items: readonly T[];
  readonly nextAfter: string | null;
}

/** A device of the By-device view: its held count and newest held submit (phone masked like the list). */
export interface HeldDeviceView {
  readonly deviceKey: string;
  readonly heldCount: number;
  readonly latest: HeldOrderView;
}

/** What "Not spam" answers: the order placed, its number for the toast. */
export interface HeldReleasedView {
  readonly codOrderId: string;
  readonly orderNumber: string;
}

/**
 * What a discard answers: how many held submits went; for a bulk discard, whether more may remain (call again); with a
 * block, whether the block is new.
 */
export interface HeldDiscardedView {
  readonly discarded: number;
  readonly more?: boolean;
  readonly blocked?: boolean;
}

/** The stable codes of the spam API's refusals. */
export const SPAM_ERROR_CODES = {
  INVALID_INPUT: 'spam.invalid-input',
  STORE_FORBIDDEN: 'spam.store-forbidden',
  BUSINESS_FORBIDDEN: 'spam.business-forbidden',
  HOLD_NOT_FOUND: 'spam.hold-not-found',
  HOLD_ALREADY_HANDLED: 'spam.hold-already-handled',
  HOLD_UNAVAILABLE: 'spam.hold-unavailable',
  NOT_FOUND: 'spam.not-found',
  TRUSTED_DEVICES_FULL: 'spam.trusted-devices-full',
  RULES_FULL: 'spam.rules-full',
  RULE_NOT_FOUND: 'spam.rule-not-found',
  RULE_OUTDATED: 'spam.rule-outdated',
} as const;

/** The 409 body of a hold "Not spam" cannot place now; the hold stays. */
export interface HoldUnavailableAnswer {
  readonly code: typeof SPAM_ERROR_CODES.HOLD_UNAVAILABLE;
  readonly reason: HoldUnavailableReason;
}

/** `GET` and `PUT /spam/settings`: the store, the request's active store when none is named. */
export const spamSettingsQuerySchema = z.strictObject({ storeId: idSchema.optional() });

/** `POST /spam/allowed-phones`: a number the business never holds, typed in any format. */
export const allowedPhoneBodySchema = z.strictObject({ phone: buyerPhoneSchema });

/** `POST /spam/trusted-devices`: a team device the business never holds. */
export const trustedDeviceBodySchema = z.strictObject({ deviceKey: deviceKeySchema });

/** What `POST /orders/ban` answers: the block row (phone masked like the list) and whether this call made it. */
export interface OrderBanView {
  readonly block: SpamBlockView;
  readonly created: boolean;
}

/** What `POST /orders/unban` answers: whether a block was lifted (false: none was there). */
export interface OrderUnbanView {
  readonly unbanned: boolean;
}
