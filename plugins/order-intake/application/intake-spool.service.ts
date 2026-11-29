import type { IntakeHoldReason, PublicOrderDraft } from '@cod/shared';
import { INTAKE_BUCKET_HOLD_REASONS } from '../domain/constants';
import { IntakeDegradedError, IntakeUnavailableError } from '../domain/errors';
import type { IntakeRequestSignals, IntakeResult, IntakeScope, IntakeScreening } from '../domain/intake';
import { holdableToken } from '../domain/intake-pricing';
import { intakeQuoteRequestOf, quoteHashOf } from '../domain/intake-request';
import type { IntakeGuardsPort } from '../domain/ports/intake-guards.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { IntakeSpoolFlagPort, IntakeSpoolPort } from '../domain/ports/intake-spool.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { spoolEntryOf } from '../domain/spool';
import type { IntakeService } from './intake.service';

/** The intake as the spool drives it: a submit, or a replay of one (D3424). */
export interface IntakeAcceptPort {
  accept: IntakeService['accept'];
}

/** What the spool path reads and writes through. */
export interface IntakeSpoolServicePorts {
  readonly intake: IntakeAcceptPort;
  readonly pricing: IntakePricingPort;
  readonly guards: Pick<IntakeGuardsPort, 'consumeStoreBucket'>;
  readonly spool: IntakeSpoolPort;
  readonly flag: IntakeSpoolFlagPort;
}

const BUCKET_REASONS: readonly IntakeHoldReason[] = Object.values(INTAKE_BUCKET_HOLD_REASONS);
const isOverBucket = (reasons: readonly IntakeHoldReason[]): boolean =>
  reasons.some((reason) => BUCKET_REASONS.includes(reason));

/** A submit the intake could not place, with what its screening found. */
interface DegradedSubmit {
  readonly scope: IntakeScope;
  readonly draft: PublicOrderDraft;
  readonly signals: IntakeRequestSignals;
  readonly screening: IntakeScreening;
}

/**
 * The store route's intake with the degraded mode of system-design §2.2 (D3424): a submit the intake could not place
 * because Postgres was unreachable is kept in the Valkey spool and answered 202, to be replayed once Postgres is back.
 * Only a token whose signature and expiry the signer accepts alone (no database) is kept, once per quote hash, and
 * only while its store's bucket has room (D3493): a submit already over its device, IP or store bucket answers 503
 * instead of a spooled hold, so one client cannot fill the spool every store shares. With the flag
 * `intake.spool.enabled` off, a token that does not verify, a full spool, or Valkey down too, the answer is an empty 503.
 */
export class IntakeSpoolService {
  constructor(private readonly ports: IntakeSpoolServicePorts) {}

  /** The intake's answer to the submit, or `spooled` when Postgres was unreachable and the spool kept it. */
  async accept(
    ctx: OperationContext,
    scope: IntakeScope,
    draft: PublicOrderDraft,
    signals: IntakeRequestSignals,
  ): Promise<IntakeResult> {
    try {
      return await this.ports.intake.accept(ctx, scope, draft, signals);
    } catch (error: unknown) {
      if (!(error instanceof IntakeDegradedError)) throw error;
      return this.spool({ scope, draft, signals, screening: error.screening }, error);
    }
  }

  private async spool(submit: DegradedSubmit, fault: IntakeDegradedError): Promise<IntakeResult> {
    const { scope, draft, signals } = submit;
    if (!(await this.ports.flag.enabled(scope))) throw new IntakeUnavailableError('spool_disabled', { cause: fault });
    const verdict = this.ports.pricing.verifySignature({
      scope,
      token: draft.quoteToken,
      request: intakeQuoteRequestOf(draft),
      at: signals.receivedAt,
    });
    // A 409 with a fresh quote needs the database; a token the signer alone refuses is not worth keeping.
    if (!verdict.ok) throw new IntakeUnavailableError('token_unverified', { cause: fault });
    // Its replay could only be refused or held at shipping 0 for a place the store does not deliver (#358).
    if (!holdableToken(verdict.token)) throw new IntakeUnavailableError('delivery_unresolved', { cause: fault });
    // A double tap or resend of a token already spooled is answered as received and spends no bucket (D3493).
    if (await this.alreadySpooled(submit)) return { kind: 'spooled' };
    if (await this.overLimit(submit, fault)) throw new IntakeUnavailableError('over_limit', { cause: fault });
    return this.append(submit);
  }

  private async alreadySpooled({ draft }: DegradedSubmit): Promise<boolean> {
    try {
      return await this.ports.spool.isSpooled(quoteHashOf(draft.quoteToken));
    } catch (error: unknown) {
      throw new IntakeUnavailableError('spool_unavailable', { cause: error });
    }
  }

  /**
   * Whether the submit is over a bucket (D3493): its device or IP bucket at submit time, or the shared store bucket,
   * counted here (it lives in Valkey) unless the intake already counted it before the fault (D3442).
   */
  private async overLimit({ scope, screening }: DegradedSubmit, fault: IntakeDegradedError): Promise<boolean> {
    if (isOverBucket(screening.holdReasons)) return true;
    if (fault.storeCounted) return false;
    return (await this.ports.guards.consumeStoreBucket(scope)).length > 0;
  }

  private async append(submit: DegradedSubmit): Promise<IntakeResult> {
    try {
      await this.ports.spool.append(spoolEntryOf(submit));
    } catch (error: unknown) {
      throw new IntakeUnavailableError('spool_unavailable', { cause: error });
    }
    return { kind: 'spooled' };
  }
}
