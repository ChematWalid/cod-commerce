import type { CarrierCapabilities } from './adapter';
import type { CarrierField, CarrierFieldProblem } from './fields';
import type { CarrierRefundRates } from './schemas';

/** Whether an account's credentials work; a refused sign-in sets `auth_failed` until they are saved again (D5112). */
export const CARRIER_ACCOUNT_STATUSES = ['active', 'auth_failed'] as const;
/** One of the {@link CARRIER_ACCOUNT_STATUSES}. */
export type CarrierAccountStatus = (typeof CARRIER_ACCOUNT_STATUSES)[number];

/**
 * Why an account's prices were not read last time. `unused`: no fee group names the account. `auth`: the sign-in was
 * refused. `no_prices`: the carrier gave none for this account. `unusable`: its answer could not be written.
 */
export const CARRIER_PRICE_PROBLEMS = [
  'unused',
  'auth',
  'rate_limited',
  'unavailable',
  'no_prices',
  'unusable',
] as const;
/** One of the {@link CARRIER_PRICE_PROBLEMS}. */
export type CarrierPriceProblem = (typeof CARRIER_PRICE_PROBLEMS)[number];

/** How far the sync of an account's prices into its fee groups is. */
export interface CarrierPriceSyncView {
  /** When prices were last written, ISO 8601; null before the first time. */
  readonly syncedAt: string | null;
  /** Null after a sync that worked. */
  readonly problem: CarrierPriceProblem | null;
  /** A sync is asked for or running, beyond the daily one. */
  readonly pending: boolean;
}

/** A name in the dashboard's languages. */
export type CarrierNames = Readonly<Record<'ar' | 'en', string>>;

/** A system of the catalogue: with its connect form once its adapter is registered, else coming soon (D5102). */
export type CarrierSystemView = { readonly key: string; readonly names: CarrierNames } & (
  | {
      readonly status: 'available';
      readonly form: readonly CarrierField[];
      readonly capabilities: CarrierCapabilities;
    }
  | { readonly status: 'coming_soon' }
);

/** What `GET /delivery/carriers/catalogue` answers. */
export interface CarrierCatalogueView {
  readonly families: readonly {
    readonly key: string;
    readonly names: CarrierNames;
    readonly systems: readonly CarrierSystemView[];
  }[];
}

/** What is shown of a stored credential, never its value; `last4` is null for one under 12 characters. */
export interface CarrierCredentialView {
  readonly isSet: boolean;
  readonly last4: string | null;
}

/** One connected account, as every account route answers it. */
export interface CarrierAccountDetails {
  readonly id: string;
  /** The catalogue key. */
  readonly system: string;
  readonly name: string;
  readonly status: CarrierAccountStatus;
  /** The carrier could not say whether the saved credentials work; false again once a check succeeds. */
  readonly credentialsUnchecked?: boolean;
  /** Present when parcels cannot be sent with this carrier yet. */
  readonly connectOnly?: true;
  /** Only for a carrier that gives prices. */
  readonly priceSync?: CarrierPriceSyncView;
  readonly autoValidate: boolean;
  readonly writeOpeningNote: boolean;
  readonly openingAllowed: boolean;
  readonly overweightAllowanceKg: number | null;
  readonly overweightRate: number | null;
  readonly volumetricAllowance: number | null;
  readonly refundRates: CarrierRefundRates;
  /** The member who delivers, by administrator id; the name is null while they have none. */
  readonly assignee: { readonly id: string; readonly name: string | null } | null;
  /** The form's `config` values by field key, the `member` field included. */
  readonly config: Readonly<Record<string, string>>;
  /** The form's `credential` fields by field key. */
  readonly credentials: Readonly<Record<string, CarrierCredentialView>>;
  /** Null unless the carrier sends webhooks and the caller may edit carriers on every store. */
  readonly webhookKey: string | null;
  /** ISO 8601. */
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** The extra part of a `carriers.account-has-parcels` body. */
export interface CarrierAccountParcelsBody {
  readonly parcels: number;
}

/** The extra part of a `carriers.fields-invalid` body: the refused fields by key, never a value. */
export interface CarrierFieldProblemsBody {
  readonly fields: readonly { readonly field: string; readonly problem: CarrierFieldProblem }[];
}
