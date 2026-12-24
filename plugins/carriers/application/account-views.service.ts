import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CarrierAccountDetails,
  type CarrierAdapter,
  type CarrierCredentialView,
  type TenantScope,
} from '@cod/shared';
import { configOf } from '../domain/account-fields';
import { CarrierAccountRefusalError } from '../domain/errors';
import { priceSyncViewOf } from '../domain/price-sync';
import type { CarrierMembers } from '../domain/ports/account-guards.port';
import type { AccountSecrets } from '../domain/ports/account-secrets.port';
import type { CarrierAccountRecord, CarrierAccountStore } from '../domain/ports/account-store.port';
import type { CarrierAdapterRegistry } from './adapter-registry';

/** What the account reads go through. */
export interface AccountViewsPorts {
  readonly adapters: CarrierAdapterRegistry;
  readonly accounts: CarrierAccountStore;
  readonly secrets: AccountSecrets;
  readonly members: CarrierMembers;
}

/** What a view shows beyond the row. */
interface Beside {
  readonly credentials: Readonly<Record<string, CarrierCredentialView>>;
  readonly names: ReadonlyMap<string, string | null>;
  readonly showWebhookKey: boolean;
}

type Credentials = Readonly<Record<string, CarrierCredentialView>>;

/** Every credential of the form, set or not; without an adapter, the ones that are stored. */
function credentialsOf(adapter: CarrierAdapter | undefined, stored: Credentials): Credentials {
  if (adapter === undefined) return stored;
  const keys = adapter.form.filter((field) => field.group === 'credential').map((field) => field.key);
  return Object.fromEntries(keys.map((key) => [key, stored[key] ?? { isSet: false, last4: null }]));
}

/** What only the accounts of some carriers show. */
const byCapability = (
  account: CarrierAccountRecord,
  { capabilities }: CarrierAdapter,
): Pick<CarrierAccountDetails, 'connectOnly' | 'priceSync'> => ({
  ...(capabilities.connectOnly === true ? { connectOnly: true } : {}),
  ...(capabilities.prices ? { priceSync: priceSyncViewOf(account) } : {}),
});

function detailsOf(
  account: CarrierAccountRecord,
  adapter: CarrierAdapter | undefined,
  { credentials, names, showWebhookKey }: Beside,
): CarrierAccountDetails {
  const { assigneeId } = account;
  return {
    id: account.id,
    system: account.system,
    name: account.name,
    status: account.status,
    credentialsUnchecked: account.credentialsUnchecked,
    ...(adapter === undefined ? {} : byCapability(account, adapter)),
    autoValidate: account.autoValidate,
    writeOpeningNote: account.writeOpeningNote,
    openingAllowed: account.openingAllowed,
    overweightAllowanceKg: account.overweightAllowanceKg,
    overweightRate: account.overweightRate,
    volumetricAllowance: account.volumetricAllowance,
    refundRates: { home: account.returnFeeHome, desk: account.returnFeeDesk },
    assignee: assigneeId === null ? null : { id: assigneeId, name: names.get(assigneeId) ?? null },
    config: configOf(adapter?.form ?? [], account),
    credentials: credentialsOf(adapter, credentials),
    webhookKey: showWebhookKey && adapter?.capabilities.webhook === true ? account.webhookKey : null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

/** The business's accounts as the API shows them: a credential only as set or not with its last four characters. */
export class AccountViewsService {
  constructor(private readonly ports: AccountViewsPorts) {}

  /** Every account, oldest first. `showWebhookKey`: the caller may edit carriers. */
  async list(scope: TenantScope, showWebhookKey: boolean): Promise<readonly CarrierAccountDetails[]> {
    return this.viewsOf(scope, await this.ports.accounts.list(scope), showWebhookKey);
  }

  /** @throws {CarrierAccountRefusalError} when the business has no such account. */
  async get(scope: TenantScope, id: string, showWebhookKey: boolean): Promise<CarrierAccountDetails> {
    const account = await this.ports.accounts.find(scope, id);
    const [view] = await this.viewsOf(scope, account === null ? [] : [account], showWebhookKey);
    if (view === undefined) throw new CarrierAccountRefusalError(C.NOT_FOUND);
    return view;
  }

  private async viewsOf(
    scope: TenantScope,
    accounts: readonly CarrierAccountRecord[],
    showWebhookKey: boolean,
  ): Promise<CarrierAccountDetails[]> {
    if (accounts.length === 0) return [];
    const secrets = await this.ports.secrets.states(scope);
    const withMember = accounts.some((account) => account.assigneeId !== null);
    const members = withMember ? await this.ports.members.list(scope) : [];
    const names = new Map(members.map((member) => [member.id, member.name]));
    return accounts.map((account) =>
      detailsOf(account, this.ports.adapters.find(account.system), {
        credentials: secrets.get(account.id) ?? {},
        names,
        showWebhookKey,
      }),
    );
  }
}
