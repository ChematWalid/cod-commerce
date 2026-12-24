import { type CarrierAccountView, type CarrierCall, CarrierRateLimitedError, DomainError } from '@cod/shared';
import { simpleAnswer } from '../domain/answers';
import { ERROR_CODES, SECOND_MS, VALIDATE_RETRY_MS, VALIDATE_WAIT_MS } from '../domain/constants';
import { isCancelled } from '../domain/statuses';
import type { EcotrackApi } from './ecotrack-api';
import type { StatusReader } from './status-reader';

/** Validates parcels: the carrier takes one only after that, and then it can no longer be changed or deleted. */
export class ParcelValidator {
  constructor(private readonly options: { readonly api: EcotrackApi; readonly statuses: StatusReader }) {}

  /** Whether the parcel is validated now, by this request or an earlier one. */
  async validate(account: CarrierAccountView, trackingNumber: string, call: CarrierCall): Promise<boolean> {
    const path = `valid/order?tracking=${encodeURIComponent(trackingNumber)}`;
    const asked = { method: 'POST', path, schema: simpleAnswer, operation: 'validate' } as const;
    const answer = await this.options.api.ask(account, asked, call);
    if (!answer.ok) return false;
    if (answer.data.success) return true;
    if (answer.data.error !== ERROR_CODES.notChangeable) return false;
    // "Can no longer be changed" is what an earlier validation gets, and a cancelled parcel.
    const status = await this.options.statuses.wordOf(account, trackingNumber, call);
    return status !== null && !isCancelled(status);
  }

  /**
   * {@link validate} right after a create. The parcel exists whatever comes of it, so nothing is thrown and a slow
   * answer is not waited for: a parcel not surely validated waits for a member, or for the next poll to tell.
   */
  async tryValidate(account: CarrierAccountView, trackingNumber: string, call: CarrierCall): Promise<boolean> {
    const turn = { isOver: false };
    let timer: NodeJS.Timeout | undefined;
    const tooLate = new Promise<false>((resolve) => {
      timer = setTimeout(resolve, VALIDATE_WAIT_MS, false);
    });
    const validated = this.inTurn(turn, () => this.validate(account, trackingNumber, call)).catch((error: unknown) => {
      if (!(error instanceof DomainError)) this.options.api.unreadable('validate');
      return false;
    });
    try {
      return await Promise.race([validated, tooLate]);
    } finally {
      turn.isOver = true;
      clearTimeout(timer);
    }
  }

  /** Many dispatches at once use up the account's pace; a request that did not leave is tried again until `turn` is over. */
  private async inTurn(turn: { readonly isOver: boolean }, ask: () => Promise<boolean>): Promise<boolean> {
    while (!turn.isOver) {
      try {
        return await ask();
      } catch (error: unknown) {
        if (!(error instanceof CarrierRateLimitedError) || !error.notSent) throw error;
        const wait = Math.max((error.retryAfterSeconds ?? 0) * SECOND_MS, VALIDATE_RETRY_MS);
        if (wait >= VALIDATE_WAIT_MS) return false;
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    return false;
  }
}
