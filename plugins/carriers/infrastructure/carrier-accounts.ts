import { CARRIER_ACCOUNT_ERROR_CODES, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierAccountRefusalError, CarrierFieldsError } from '../domain/errors';
import { isSameSave } from '../domain/ports/account-store.port';
import { loginStampOf } from '../domain/login-stamp';
import { ANSWERS_AGAIN } from '../domain/silence';
import type { CallAccounts, CarrierCallAccount } from '../domain/ports/carrier-call.port';
import { TenantAccountSecrets } from './account-secrets.adapter';
import { CarrierAccountDirectory, type CarrierAccountRef, type PollableAccount } from './carrier-account-directory';
import { CarrierAccountRepository } from './carrier-account.repository';

/** A save landing between the two reads is rare; a second one in a row is left to the caller's own retry. */
const FOR_CALL_TRIES = 2;

/** The carrier accounts for the other delivery plugins (M8): webhooks, polling and workers. */
@Injectable()
export class CarrierAccounts implements CallAccounts {
  constructor(
    private readonly directory: CarrierAccountDirectory,
    private readonly accounts: CarrierAccountRepository,
    private readonly secrets: TenantAccountSecrets,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  /**
   * The account of `system` a webhook names by its key, in whatever business; null for none or a malformed key.
   *
   * A suspended business's account is found too, on purpose: its parcels already on the road keep moving, and a webhook
   * that is dropped is lost, while the polling it skips ({@link pollable}) catches up once the business is active. Apply
   * the events; only calls to the carrier stop.
   */
  byWebhookKey(system: string, webhookKey: string): Promise<CarrierAccountRef | null> {
    return this.directory.byWebhookKey(system, webhookKey);
  }

  /**
   * The one credential `fieldKey`, for a webhook's signature: the only credential a request handler may read. Null when
   * it is not set or cannot be decrypted, so the check fails closed.
   */
  async webhookSecret(scope: TenantScope, accountId: string, fieldKey: string): Promise<string | null> {
    try {
      return (await this.secrets.reveal(scope, accountId, [fieldKey]))[fieldKey] ?? null;
    } catch (error: unknown) {
      if (error instanceof CarrierFieldsError) return null;
      throw error;
    }
  }

  /** Whether the credential `fieldKey` is saved, readable or not; for telling an account never set up from a lost key. */
  async hasCredential(scope: TenantScope, accountId: string, fieldKey: string): Promise<boolean> {
    return (await this.secrets.states(scope)).get(accountId)?.[fieldKey]?.isSet === true;
  }

  /**
   * The scope's account with its credentials revealed, or null. Workers only: no request handler may call it. The two
   * are read apart, so the account is read again after: a token saved in between must never go to the old address.
   *
   * @throws {CarrierAccountRefusalError} `account-changed` when it was saved during both tries; the caller retries later.
   * @throws {CarrierFieldsError} naming the credentials that can no longer be decrypted, until they are typed again.
   */
  async forCall(scope: TenantScope, accountId: string): Promise<CarrierCallAccount | null> {
    for (let tries = 0; tries < FOR_CALL_TRIES; tries += 1) {
      const account = await this.accounts.find(scope, accountId);
      if (account === null) return null;
      const credentials = await this.secrets.reveal(scope, accountId);
      const reread = await this.accounts.find(scope, accountId);
      if (reread === null) return null;
      if (!isSameSave(reread, account)) continue;
      const { system, autoValidate, config, status, credentialsVersion, silentSince, unansweredAt } = account;
      return {
        accountId,
        system,
        autoValidate,
        credentials,
        config,
        status,
        credentialsVersion,
        loginStamp: loginStampOf(account),
        silence: { silentSince, unansweredAt },
      };
    }
    throw new CarrierAccountRefusalError(CARRIER_ACCOUNT_ERROR_CODES.CHANGED);
  }

  /** A webhook the carrier signed proves that it was up when it came, so a silence begun before it is over. */
  async heardFrom(scope: TenantScope, accountId: string, at: Date): Promise<void> {
    const account = await this.accounts.find(scope, accountId);
    if (account === null || account.silentSince === null || account.silentSince > at) return;
    await this.accounts.note(scope, accountId, ANSWERS_AGAIN);
  }

  /**
   * Up to `limit` active accounts, of every business, whose adapter polls, with an id above `after` (`'0'` to start). One the
   * carrier refused is left out until its credentials are saved again, and so is a suspended business.
   */
  pollable(after: string, limit: number): Promise<readonly PollableAccount[]> {
    return this.directory.activeOf(this.adapters.pollingSystems(), after, limit);
  }

  /** The most parcels the poll names in one call to `system`; undefined when its adapter sets none. */
  pollBatchOf(system: string): number | undefined {
    return this.adapters.pollBatchOf(system);
  }
}
