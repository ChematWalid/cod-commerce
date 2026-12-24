import {
  BUYER_PHONE_FORMAT,
  type HeldDevice,
  type HeldOrderRecord,
  type HoldReason,
  type IntakeSignalFlag,
  type PublicOrderDraft,
  toStoreId,
} from '@cod/shared';
import { type AnswerBody, answerBodyOf } from './accepted-answer';
import { INTAKE_HOLD_RETENTION_DAYS } from './constants';
import type { IntakeScope, VerifiedQuoteToken } from './intake';
import type { HeldDraft, HoldReasonParams, IntakeHoldRow } from './rows';

const MS_PER_DAY = 86_400_000;

/** An `intake_hold` row before the store gives it an id; its answer gets the same id when it is written. */
export type NewIntakeHold = Omit<IntakeHoldRow, 'id' | 'answer'> & { readonly answer: AnswerBody };

/**
 * What a hold is built from: the verified token, the draft, why it is held (with each reason's facts), the device the
 * spam engine weighed (null when it did not) and what the screening recorded.
 */
export interface IntakeHoldSource {
  readonly scope: IntakeScope;
  readonly quoteHash: string;
  readonly token: VerifiedQuoteToken;
  readonly draft: PublicOrderDraft;
  readonly reasons: readonly HoldReason[];
  readonly device: HeldDevice | null;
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

/** The params of `reasons` by code, or null when no reason has any. */
function reasonParamsOf(reasons: readonly HoldReason[]): HoldReasonParams | null {
  const withParams = reasons.filter((reason) => reason.params !== undefined);
  if (withParams.length === 0) return null;
  return Object.fromEntries(withParams.map(({ code, params }) => [code, params]));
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
    reasons: [...new Set(source.reasons.map(({ code }) => code))],
    reasonParams: reasonParamsOf(source.reasons),
    device: source.device,
    signals: [...source.signals],
    draft: heldDraftOf(draft),
    answer: answerBodyOf({ track: null, token, draft }),
    expiresAt: new Date(receivedAt.getTime() + INTAKE_HOLD_RETENTION_DAYS * MS_PER_DAY),
    createdAt: receivedAt,
  };
}

/** A hold as the spam review reads it (D4500): each reason with its params, the device, the held draft. */
export function heldOrderRecordOf(row: IntakeHoldRow): HeldOrderRecord {
  const params = row.reasonParams ?? {};
  return {
    id: row.id,
    storeId: toStoreId(row.storeId),
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    draft: row.draft,
    total: row.answer.total,
    reasons: row.reasons.map((code) => {
      const facts = params[code];
      return facts === undefined ? { code } : { code, params: facts };
    }),
    device: row.device,
  };
}

/** `0555…`, `213555…`, `+213 555…` and `00213 555…` all name the digits after the country or trunk prefix. */
const PHONE_PREFIX = new RegExp(`^(?:(?:00)?${BUYER_PHONE_FORMAT.countryCode}|${BUYER_PHONE_FORMAT.trunkPrefix})`, 'u');

/** The phone digits a held-order search names, as they appear inside the stored E.164 number. */
export const searchedPhoneDigits = (search: string): string => search.replace(/\D/gu, '').replace(PHONE_PREFIX, '');
