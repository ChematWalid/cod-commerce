import {
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  DomainError,
  type TenantScope,
} from '@cod/shared';
import { RATE_LIMITED_DEFAULT_DELAY_SECONDS } from '../domain/constants';
import type { CarrierAccountRecord, CarrierAccountStore } from '../domain/ports/account-store.port';
import type { AccountPrices, DuePriceSyncs, PriceSyncSignals, WorkerScopes } from '../domain/ports/price-sync.port';
import {
  nextPriceSyncAt,
  PRICE_CLAIM_MS,
  PRICE_RUN_ACCOUNTS,
  PRICE_RUN_MS,
  type PriceSyncOutcome,
} from '../domain/price-sync';
import type { CarrierCallFailure, CarrierCalls } from './carrier-calls';

/** What {@link PriceSyncService} works with. */
export interface PriceSyncPorts {
  readonly due: DuePriceSyncs;
  readonly scopes: WorkerScopes;
  readonly accounts: Pick<CarrierAccountStore, 'find' | 'note'>;
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly prices: AccountPrices;
  readonly signals: PriceSyncSignals;
  readonly now: () => Date;
}

/** A failed credential check as the outcome of the sync it came before. */
function outcomeOfFailure(failure: CarrierCallFailure): PriceSyncOutcome {
  if ('retryAfterSeconds' in failure) {
    return { result: 'rate_limited', retryAfterSeconds: failure.retryAfterSeconds };
  }
  const isRefused = failure.kind === 'auth' || failure.kind === 'credentials_unreadable';
  return isRefused ? { result: 'auth' } : { result: 'unavailable', isUnchecked: true };
}

/** A failed sync; a fault that is no domain error is ours, and thrown on. */
function outcomeOfError(error: unknown): PriceSyncOutcome {
  if (error instanceof CarrierRateLimitedError) {
    const retryAfterSeconds = error.retryAfterSeconds ?? RATE_LIMITED_DEFAULT_DELAY_SECONDS;
    return { result: 'rate_limited', retryAfterSeconds };
  }
  if (error instanceof CarrierAuthError) return { result: 'auth' };
  if (error instanceof CarrierUnavailableError || error instanceof CarrierNoAnswerError) {
    return { result: 'unavailable' };
  }
  if (error instanceof DomainError) return { result: 'unusable' };
  throw error;
}

/**
 * Reads the prices of the accounts that are due (P5.S4): after a connect, new credentials, a fee group that names the
 * account or a member's request, then daily. The row alone says what is due, so a run that dies loses nothing.
 */
export class PriceSyncService {
  constructor(private readonly ports: PriceSyncPorts) {}

  /**
   * Syncs what is due and counts it by result; one account that fails does not stop the others. Workers only.
   *
   * shortcut: one account after the other, move to the `carrier-polling` queue when a run no longer empties the list
   */
  async run(): Promise<{ synced: number; unsynced: number; failed: number }> {
    const { due, now, signals } = this.ports;
    const counts = { synced: 0, unsynced: 0, failed: 0 };
    const startedAt = now().getTime();
    for (const { accountId, businessId } of await due.pricesDue(now(), PRICE_RUN_ACCOUNTS)) {
      if (now().getTime() - startedAt > PRICE_RUN_MS) break;
      try {
        const result = await this.syncOne(await this.ports.scopes.of(businessId), accountId);
        if (result !== null) counts[result === 'synced' ? 'synced' : 'unsynced'] += 1;
      } catch (error: unknown) {
        counts.failed += 1;
        signals.faulted({ businessId, accountId, error: error instanceof Error ? error.name : typeof error });
      }
    }
    return counts;
  }

  /** Null when the account is gone, or no longer due. */
  private async syncOne(scope: TenantScope, accountId: string): Promise<PriceSyncOutcome['result'] | null> {
    const { accounts, signals, now } = this.ports;
    const account = await accounts.find(scope, accountId);
    if (account === null || account.pricesDueAt === null || account.pricesDueAt > now()) return null;
    const claim = new Date(now().getTime() + PRICE_CLAIM_MS);
    if (!(await accounts.note(scope, accountId, { pricesDueAt: claim }, { pricesDueAt: account.pricesDueAt }))) {
      return null;
    }
    const outcome = await this.outcomeOf(scope, account);
    const { result } = outcome;
    const endedAt = now();
    const ended = {
      pricesDueAt: nextPriceSyncAt(outcome, endedAt),
      ...(result === 'synced' ? { pricesProblem: null, pricesSyncedAt: endedAt } : { pricesProblem: result }),
    };
    // Not written when a new sync was asked for meanwhile: the account is still due, and that one tells.
    await accounts.note(scope, accountId, ended, { pricesDueAt: claim });
    signals.ended({ businessId: scope.businessId, accountId, system: account.system, result });
    return result;
  }

  private async outcomeOf(scope: TenantScope, account: CarrierAccountRecord): Promise<PriceSyncOutcome> {
    const refused = account.credentialsUnchecked ? await this.check(scope, account) : null;
    if (refused !== null) return refused;
    try {
      const result = await this.ports.prices.syncAccount(scope, account.id);
      return { result: result === 'skipped' ? 'no_prices' : result };
    } catch (error: unknown) {
      return outcomeOfError(error);
    }
  }

  /** Asks again whether the saved credentials work; null when they do. */
  private async check(scope: TenantScope, { id }: CarrierAccountRecord): Promise<PriceSyncOutcome | null> {
    const answer = await this.ports.calls.call(scope, id, async (adapter, account, call) => {
      await adapter.validateCredentials(account, call);
      return account.credentialsVersion;
    });
    if (!answer.ok) return outcomeOfFailure(answer.failure);
    await this.ports.accounts.note(scope, id, { credentialsUnchecked: false }, { credentialsVersion: answer.value });
    return null;
  }
}
