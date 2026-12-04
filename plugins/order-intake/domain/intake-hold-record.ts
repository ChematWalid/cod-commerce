import type { IntakeHoldReason, IntakeSignalFlag, PublicOrderDraft } from '@cod/shared';
import { type AnswerBody, answerBodyOf } from './accepted-answer';
import { INTAKE_HOLD_RETENTION_DAYS } from './constants';
import type { IntakeScope, VerifiedQuoteToken } from './intake';
import type { HeldDraft, IntakeHoldRow } from './rows';

const MS_PER_DAY = 86_400_000;

/** An `intake_hold` row before the store gives it an id; its answer gets the same id when it is written. */
export type NewIntakeHold = Omit<IntakeHoldRow, 'id' | 'answer'> & { readonly answer: AnswerBody };

/** What a hold is built from: the verified token, the draft, why it is held and what the screening recorded. */
export interface IntakeHoldSource {
  readonly scope: IntakeScope;
  readonly quoteHash: string;
  readonly token: VerifiedQuoteToken;
  readonly draft: PublicOrderDraft;
  readonly reasons: readonly IntakeHoldReason[];
  readonly signals: readonly IntakeSignalFlag[];
  readonly receivedAt: Date;
}

/**
 * The draft a hold keeps: everything but the Turnstile token, which is never persisted (D3429), and the raw user
 * agent; the hold keeps only what the spam engine read from it (D4516).
 */
export function heldDraftOf(draft: PublicOrderDraft): HeldDraft {
  const held = { ...draft };
  delete held.turnstileToken;
  delete held.userAgent;
  return held;
}

/**
 * A held intake (D3411): the token's totals in the accepted 201 shape with no number (`track: null`), the parsed draft
 * for the spam review, kept {@link INTAKE_HOLD_RETENTION_DAYS} days. No Vendure order, number or outbox row.
 */
export function newIntakeHoldOf(source: IntakeHoldSource): NewIntakeHold {
  const { scope, quoteHash, token, draft, receivedAt } = source;
  return {
    ...scope,
    quoteHash,
    deviceId: draft.deviceId,
    reasons: [...source.reasons],
    signals: [...source.signals],
    draft: heldDraftOf(draft),
    answer: answerBodyOf({ track: null, token, draft }),
    expiresAt: new Date(receivedAt.getTime() + INTAKE_HOLD_RETENTION_DAYS * MS_PER_DAY),
    createdAt: receivedAt,
  };
}
