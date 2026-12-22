import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAccountStatus,
  type CarrierAccountView,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierAccountRefusalError } from '../domain/errors';
import { isSameSave } from '../domain/ports/account-store.port';
import { TenantAccountSecrets } from './account-secrets.adapter';
import { CarrierAccountDirectory, type CarrierAccountRef } from './carrier-account-directory';
import { CarrierAccountRepository } from './carrier-account.repository';

/** A save landing between the two reads is rare; a second one in a row is left to the caller's own retry. */
const FOR_CALL_TRIES = 2;

/** An account ready for a carrier call, with what the caller checks around it (M4). Never log, return or enqueue one. */
export interface CarrierCallAccount extends CarrierAccountView {
  readonly status: CarrierAccountStatus;
  /** Of the credentials beside it: unchanged after a refused call, it proves the refused ones are still the saved ones. */
  readonly credentialsVersion: number;
}

/** The carrier accounts for the other delivery plugins (M8): webhooks, polling and workers. */
@Injectable()
export class CarrierAccounts {
  constructor(
    private readonly directory: CarrierAccountDirectory,
    private readonly accounts: CarrierAccountRepository,
    private readonly secrets: TenantAccountSecrets,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  /** The account of `system` a webhook names by its key, in whatever business; null for none or a malformed key. */
  byWebhookKey(system: string, webhookKey: string): Promise<CarrierAccountRef | null> {
    return this.directory.byWebhookKey(system, webhookKey);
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
      const { system, autoValidate, config, status, credentialsVersion } = account;
      return { accountId, system, autoValidate, credentials, config, status, credentialsVersion };
    }
    throw new CarrierAccountRefusalError(CARRIER_ACCOUNT_ERROR_CODES.CHANGED);
  }

  /**
   * Up to `limit` active accounts, of every business, whose adapter polls, with an id above `after` (`'0'` to start). One the
   * carrier refused is left out until its credentials are saved again, and so is a suspended business.
   */
  pollable(after: string, limit: number): Promise<readonly CarrierAccountRef[]> {
    return this.directory.activeOf(this.adapters.pollingSystems(), after, limit);
  }
}
