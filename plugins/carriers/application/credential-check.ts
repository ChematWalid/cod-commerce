import { type CarrierAccountView, type CarrierAdapter, CarrierAuthError, DomainError } from '@cod/shared';
import { answerWithin, type CallSettings } from './answer-within';

/** How a credential check ended; `reason` is a stable code, never a message. */
export interface CredentialCheckResult {
  readonly accountId: string;
  readonly system: string;
  readonly outcome: 'accepted' | 'refused' | 'unchecked';
  readonly reason?: string;
}

/** Where a credential check is reported. */
export interface CredentialCheckSignals {
  credentialsChecked(result: CredentialCheckResult): void;
}

/**
 * Asks a carrier whether credentials work before they are saved. Call it outside any transaction: it may last the whole
 * timeout.
 */
export class CredentialCheck {
  constructor(
    private readonly signals: CredentialCheckSignals,
    private readonly settings: CallSettings,
  ) {}

  /**
   * True when the credentials work, false when the carrier could not say: an outage must not stop a merchant from
   * saving. An error's message is dropped, since an adapter's fault may quote the credentials.
   *
   * @throws {CarrierAuthError} when the carrier refuses them.
   */
  async run(adapter: CarrierAdapter, account: CarrierAccountView): Promise<boolean> {
    const { accountId, system } = account;
    try {
      await answerWithin(this.settings, (call) => adapter.validateCredentials(account, call));
      this.signals.credentialsChecked({ accountId, system, outcome: 'accepted' });
      return true;
    } catch (error: unknown) {
      if (error instanceof CarrierAuthError) {
        this.signals.credentialsChecked({ accountId, system, outcome: 'refused' });
        // A fresh one: whatever an adapter attached to its own stays here.
        throw new CarrierAuthError();
      }
      const reason = error instanceof DomainError ? error.code : 'unexpected';
      this.signals.credentialsChecked({ accountId, system, outcome: 'unchecked', reason });
      return false;
    }
  }
}
