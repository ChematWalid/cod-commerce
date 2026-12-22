import type { CarrierAccountStatus, CarrierAccountView, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { TenantAccountSecrets } from './account-secrets.adapter';
import { CarrierAccountDirectory, type CarrierAccountRef } from './carrier-account-directory';
import { CarrierAccountRepository } from './carrier-account.repository';

/** An account ready for a carrier call, with what the caller checks around it (M4). Never log, return or enqueue one. */
export interface CarrierCallAccount extends CarrierAccountView {
  readonly status: CarrierAccountStatus;
  /** Read before the credentials: unchanged after a refused call, it proves the refused ones are still the saved ones. */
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

  /** The account of `system` a webhook names by its key, in whatever business; null for none. */
  byWebhookKey(system: string, webhookKey: string): Promise<CarrierAccountRef | null> {
    return this.directory.byWebhookKey(system, webhookKey);
  }

  /** The scope's account with its credentials revealed, or null. Workers only: no request handler may call it. */
  async forCall(scope: TenantScope, accountId: string): Promise<CarrierCallAccount | null> {
    const account = await this.accounts.find(scope, accountId);
    if (account === null) return null;
    const { system, autoValidate, config, status, credentialsVersion } = account;
    const credentials = await this.secrets.reveal(scope, accountId);
    return { accountId, system, autoValidate, credentials, config, status, credentialsVersion };
  }

  /**
   * Up to `limit` active accounts, of every business, whose adapter polls, with an id above `after` (`'0'` to start). One the
   * carrier refused is left out until its credentials are saved again.
   */
  pollable(after: string, limit: number): Promise<readonly CarrierAccountRef[]> {
    return this.directory.activeOf(this.adapters.pollingSystems(), after, limit);
  }
}
