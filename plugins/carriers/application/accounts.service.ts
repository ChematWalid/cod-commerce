import { randomBytes } from 'node:crypto';
import {
  ACTIVITY_ACTIONS,
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CarrierAccountCreate,
  type CarrierAccountUpdate,
  type CarrierAdapter,
  type CarrierNames,
  type CarrierRefundRates,
  type TenantScope,
} from '@cod/shared';
import { changedKeys, type FieldsPlan, planFields, type StoredFields } from '../domain/account-fields';
import { carrierSystemOf } from '../domain/catalogue';
import { WEBHOOK_KEY_BYTES } from '../domain/constants';
import { CarrierAccountParcelsError, CarrierAccountRefusalError } from '../domain/errors';
import type { AccountProducts, AccountUsage, CarrierMembers, StoreDefaults } from '../domain/ports/account-guards.port';
import type { AccountSecrets } from '../domain/ports/account-secrets.port';
import { type CarrierAccountRecord, type CarrierAccountStore, isSameSave } from '../domain/ports/account-store.port';
import type { CarrierAccountSignals, CarrierActivity, CarrierActivityLog } from '../domain/ports/carrier-activity.port';
import type { ExperimentalGate } from '../domain/ports/experimental-gate.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { CredentialCheck } from './credential-check';

/** What the account writes go through. */
export interface CarrierAccountsPorts {
  readonly adapters: CarrierAdapterRegistry;
  readonly check: CredentialCheck;
  readonly transactions: ScopedTransactions;
  readonly accounts: CarrierAccountStore;
  readonly secrets: AccountSecrets;
  readonly products: AccountProducts;
  readonly members: CarrierMembers;
  readonly usage: AccountUsage;
  readonly storeDefaults: StoreDefaults;
  readonly activity: CarrierActivityLog;
  readonly signals: CarrierAccountSignals;
  readonly experimental: ExperimentalGate;
}

/** The account a form is planned and checked for. */
type Target = Pick<CarrierAccountRecord, 'id' | 'system' | 'autoValidate' | 'config' | 'assigneeId'>;

/** A plan, and whether the carrier accepted its new credentials. */
interface CheckedPlan {
  readonly plan: FieldsPlan | undefined;
  readonly checked: boolean;
}

const NO_PLAN: CheckedPlan = { plan: undefined, checked: true };

const NOT_STORED: Pick<StoredFields, 'config' | 'assigneeId'> = { config: {}, assigneeId: null };

/**
 * Connects, edits and removes the business's carrier accounts (D5104 to D5106). The caller has checked the permission.
 * Each write opens its own transaction only after the carrier was asked, so none is held while the carrier answers.
 */
export class CarrierAccountsService {
  constructor(private readonly ports: CarrierAccountsPorts) {}

  /**
   * Connects an account and returns its id. Without a name it takes the system's in `language`.
   *
   * @throws {CarrierAccountRefusalError}, {CarrierFieldsError} or {CarrierAuthError} when the request is refused.
   */
  async connect(scope: TenantScope, input: CarrierAccountCreate, language: keyof CarrierNames): Promise<string> {
    const { fields, name = carrierSystemOf(input.system)?.names[language] ?? input.system, ...settings } = input;
    const id = this.ports.accounts.newId();
    const target = { id, system: input.system, autoValidate: input.autoValidate, ...NOT_STORED };
    const adapter = this.adapterOf(input.system);
    await this.assertOpen(scope, adapter);
    const plan = await this.planOf(scope, target, { adapter, fields, credentialKeys: [] });
    const checked = await this.checkWithCarrier(
      { ...target, config: plan.config },
      { adapter, credentials: plan.credentials },
    );
    const account = {
      ...settings,
      id,
      name,
      overweightAllowanceKg: input.overweightAllowanceKg ?? null,
      overweightRate: input.overweightRate ?? null,
      volumetricAllowance: input.volumetricAllowance ?? null,
      config: plan.config,
      assigneeId: plan.assigneeId,
      credentialsUnchecked: !checked,
      pricesDueAt: adapter.capabilities.prices ? new Date() : null,
      webhookKey: randomBytes(WEBHOOK_KEY_BYTES).toString('hex'),
    };
    await this.ports.transactions.run(scope, async (tx) => {
      await this.ports.accounts.insert(tx, account);
      await this.ports.secrets.put(tx, id, plan.credentials);
      await this.record(tx, account, {
        action: ACTIVITY_ACTIONS.CARRIER_ACCOUNT_CONNECTED,
        summary: 'Carrier connected',
      });
    });
    this.ports.signals.accountChanged({ action: 'connected', system: input.system });
    return id;
  }

  /**
   * Edits an account; what the request leaves out stays. A new login is checked with the carrier, raises
   * `credentialsVersion` and makes a refused account active again; a webhook secret is only stored.
   *
   * @throws {CarrierAccountRefusalError} `account-changed` when it was saved by someone else meanwhile, or as
   * {@link connect}.
   */
  async update(scope: TenantScope, id: string, { fields, ...settings }: CarrierAccountUpdate): Promise<void> {
    const before = await this.found(this.ports.accounts.find(scope, id));
    const { plan, checked } = fields === undefined ? NO_PLAN : await this.checkedPlan(scope, before, fields);
    const { credentials = {}, isNewLogin = false, config = before.config } = plan ?? {};
    const mayBeOtherStore = isNewLogin || changedKeys(before.config, config).length > 0;
    await this.ports.transactions.run(scope, async (tx) => {
      const locked = await this.found(this.ports.accounts.lock(tx, id));
      if (!isSameSave(locked, before)) throw new CarrierAccountRefusalError(C.CHANGED);
      const patch = { ...settings, assigneeId: plan === undefined ? locked.assigneeId : plan.assigneeId };
      await this.ports.accounts.update(tx, id, {
        ...patch,
        config,
        ...(isNewLogin
          ? { credentialsVersion: locked.credentialsVersion + 1, status: 'active', credentialsUnchecked: !checked }
          : {}),
        // Any field may change what the carrier bills, such as the departure wilaya.
        ...(plan !== undefined && this.givesPrices(before.system)
          ? { pricesDueAt: new Date(), pricesProblem: null }
          : {}),
      });
      await this.ports.secrets.put(tx, id, credentials);
      if (mayBeOtherStore) await this.ports.products.removeAll(tx, id);
      await this.record(
        tx,
        { ...locked, name: settings.name ?? locked.name },
        {
          action: ACTIVITY_ACTIONS.CARRIER_ACCOUNT_UPDATED,
          summary: 'Carrier account updated',
          changedFields: [
            ...changedKeys({ ...locked }, { ...locked, ...patch }),
            ...changedKeys(locked.config, config),
            ...Object.keys(credentials),
          ],
        },
      );
    });
    this.ports.signals.accountChanged({ action: 'updated', system: before.system });
  }

  /**
   * Asks for the account's prices to be read again; the worker does it within a minute.
   *
   * @throws {CarrierAccountRefusalError} `system-unavailable` for a carrier that gives no prices.
   */
  async requestPriceSync(scope: TenantScope, id: string): Promise<void> {
    const { system } = await this.found(this.ports.accounts.find(scope, id));
    if (!this.givesPrices(system)) throw new CarrierAccountRefusalError(C.SYSTEM_UNAVAILABLE);
    await this.ports.accounts.note(scope, id, { pricesDueAt: new Date(), pricesProblem: null });
  }

  /** Sets what the carrier bills for a returned parcel (D5106). */
  async setRefundRates(scope: TenantScope, id: string, { home, desk }: CarrierRefundRates): Promise<void> {
    const system = await this.ports.transactions.run(scope, async (tx) => {
      const account = await this.found(this.ports.accounts.lock(tx, id));
      await this.ports.accounts.update(tx, id, { returnFeeHome: home, returnFeeDesk: desk });
      await this.record(tx, account, {
        action: ACTIVITY_ACTIONS.CARRIER_REFUND_RATES_UPDATED,
        summary: 'Carrier refund rates updated',
      });
      return account.system;
    });
    this.ports.signals.accountChanged({ action: 'refund_rates', system });
  }

  /**
   * Removes an account with its credentials, and clears it from the stores that default to it. The row stays, since
   * its parcels keep pointing at it. Its lock stops a dispatch from starting meanwhile (M13).
   *
   * @throws {CarrierAccountRefusalError} `account-busy` while the account is in use.
   * @throws {CarrierAccountParcelsError} while parcels are in doubt, or on the road unless staff move them by hand.
   */
  async delete(scope: TenantScope, id: string): Promise<void> {
    const system = await this.ports.transactions.run(scope, async (tx) => {
      const account = await this.found(this.ports.accounts.lock(tx, id));
      if (await this.ports.usage.isInUse(tx, id)) throw new CarrierAccountRefusalError(C.BUSY);
      const inDoubt = await this.ports.usage.parcelsInDoubt(tx, id);
      if (inDoubt > 0) throw new CarrierAccountParcelsError(C.HAS_PARCELS_IN_DOUBT, inDoubt);
      if (this.ports.adapters.find(account.system)?.capabilities.manualStatus !== true) {
        const parcels = await this.ports.usage.parcelsOnTheWay(tx, id);
        if (parcels > 0) throw new CarrierAccountParcelsError(C.HAS_PARCELS, parcels);
      }
      await this.ports.secrets.removeAll(tx, id);
      await this.ports.products.removeAll(tx, id);
      await this.ports.storeDefaults.clear(tx, id);
      await this.ports.accounts.markDeleted(tx, id);
      await this.record(tx, account, { action: ACTIVITY_ACTIONS.CARRIER_ACCOUNT_DELETED, summary: 'Carrier removed' });
      return account.system;
    });
    this.ports.signals.accountChanged({ action: 'deleted', system });
  }

  /**
   * The plan of an edit, its new credentials checked with the carrier beside the stored ones that were not typed again.
   * Only those are revealed, so an account whose old ones can no longer be decrypted is repaired by typing them all.
   */
  private async checkedPlan(
    scope: TenantScope,
    target: CarrierAccountRecord,
    fields: Readonly<Record<string, string>>,
  ): Promise<CheckedPlan> {
    const adapter = this.adapterOf(target.system);
    const credentialKeys = Object.keys((await this.ports.secrets.states(scope)).get(target.id) ?? {});
    await this.assertUnchanged(scope, target);
    const plan = await this.planOf(scope, target, { adapter, fields, credentialKeys });
    if (!plan.isNewLogin || !adapter.capabilities.usesNetwork) {
      return { plan, checked: true };
    }
    await this.assertOpen(scope, adapter);
    const kept = adapter.form
      .map((field) => field.key)
      .filter((key) => credentialKeys.includes(key) && !Object.hasOwn(plan.credentials, key));
    const stored = kept.length === 0 ? {} : await this.ports.secrets.reveal(scope, target.id, kept);
    await this.assertUnchanged(scope, target);
    const credentials = { ...stored, ...plan.credentials };
    const checked = await this.checkWithCarrier({ ...target, config: plan.config }, { adapter, credentials });
    return { plan, checked };
  }

  /**
   * Reads the account again after its credentials: a token saved in between must never go to the address read before it.
   *
   * @throws {CarrierAccountRefusalError} `account-changed`, or `account-not-found` once it is deleted.
   */
  private async assertUnchanged(scope: TenantScope, account: CarrierAccountRecord): Promise<void> {
    const now = await this.found(this.ports.accounts.find(scope, account.id));
    if (!isSameSave(now, account)) throw new CarrierAccountRefusalError(C.CHANGED);
  }

  private async planOf(
    scope: TenantScope,
    { config, assigneeId }: Target,
    {
      adapter,
      fields,
      credentialKeys,
    }: { adapter: CarrierAdapter; fields: Readonly<Record<string, string>>; credentialKeys: readonly string[] },
  ): Promise<FieldsPlan> {
    const plan = planFields(adapter.form, fields, { config, assigneeId, credentialKeys });
    if (plan.newAssigneeId !== null) await this.assertActiveMember(scope, plan.newAssigneeId);
    return plan;
  }

  private async assertActiveMember(scope: TenantScope, id: string): Promise<void> {
    const members = await this.ports.members.list(scope);
    if (!members.some((member) => member.id === id && member.active)) {
      throw new CarrierAccountRefusalError(C.ASSIGNEE_NOT_ELIGIBLE);
    }
  }

  /** False when the carrier could not say whether the credentials work, or is not asked yet (`connectOnly`). */
  private async checkWithCarrier(
    { id, system, autoValidate, config }: Target,
    { adapter, credentials }: { adapter: CarrierAdapter; credentials: Readonly<Record<string, string>> },
  ): Promise<boolean> {
    if (adapter.capabilities.connectOnly === true) return false;
    if (!adapter.capabilities.usesNetwork) return true;
    return this.ports.check.run(adapter, { accountId: id, system, autoValidate, credentials, config });
  }

  /** An experimental carrier takes new credentials only behind its flag; an account connected before keeps working (D5404). */
  private async assertOpen(scope: TenantScope, { experimental }: CarrierAdapter): Promise<void> {
    if (experimental !== true || (await this.ports.experimental.isOpen(scope))) return;
    throw new CarrierAccountRefusalError(C.SYSTEM_UNAVAILABLE);
  }

  private givesPrices(system: string): boolean {
    return this.ports.adapters.find(system)?.capabilities.prices === true;
  }

  private adapterOf(system: string): CarrierAdapter {
    const adapter = this.ports.adapters.find(system);
    if (adapter === undefined) throw new CarrierAccountRefusalError(C.SYSTEM_UNAVAILABLE);
    return adapter;
  }

  private async found(reading: Promise<CarrierAccountRecord | null>): Promise<CarrierAccountRecord> {
    const account = await reading;
    if (account === null) throw new CarrierAccountRefusalError(C.NOT_FOUND);
    return account;
  }

  private record(
    tx: TenantScope,
    { id, system, name }: Pick<CarrierAccountRecord, 'id' | 'system' | 'name'>,
    {
      changedFields,
      ...entry
    }: Pick<CarrierActivity, 'action' | 'summary'> & { readonly changedFields?: readonly string[] },
  ): Promise<void> {
    const diff = { system, name, ...(changedFields === undefined ? {} : { changedFields }) };
    return this.ports.activity.record(tx, { ...entry, entityId: id, diff });
  }
}
