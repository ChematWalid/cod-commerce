import {
  type ChallengeOutcome,
  DomainError,
  INTAKE_HOLD_REASONS,
  INTAKE_SIGNAL_FLAGS,
  type IntakeHoldReason,
  type IntakeSignalFlag,
  type PublicOrderDraft,
  publicOrderDraftSchema,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { z } from 'zod';
import type { IntakeClient, IntakeRequestSignals, IntakeScope, IntakeScreening, SpoolReplay } from './intake';
import { heldDraftOf } from './intake-hold-record';
import { quoteHashOf } from './intake-request';
import type { HeldDraft } from './rows';
import { INTAKE_SPOOL_ENTRY_VERSION } from './spool-constants';

/** What Turnstile said about a spooled submit, taken once at submit time and never asked again (D3424). */
export type SpoolTurnstile = ChallengeOutcome | 'missing' | 'disabled';

/**
 * A submit the intake could not place because Postgres was unreachable (D3424): the signed store, the draft without
 * its Turnstile token (D3429), when it arrived and what the screening found. Replay runs it through the intake again
 * with this screening, so siteverify and the buckets are never asked twice; the sender is not kept (D3493).
 */
export interface SpoolEntry {
  readonly scope: IntakeScope;
  readonly draft: HeldDraft;
  readonly quoteHash: string;
  readonly receivedAt: Date;
  readonly turnstile: SpoolTurnstile;
  readonly holdReasons: readonly IntakeHoldReason[];
  readonly signals: readonly IntakeSignalFlag[];
}

/** A spool entry as the stream holds it: its stream id, and the entry, or `null` when it cannot be read back. */
export interface SpooledEntry {
  readonly streamId: string;
  readonly entry: SpoolEntry | null;
}

/** What a spool entry is built from: the submit as the intake saw it and the screening it ran. */
export interface SpoolSource {
  readonly scope: IntakeScope;
  readonly draft: PublicOrderDraft;
  readonly signals: IntakeRequestSignals;
  readonly screening: IntakeScreening;
}

/** The Turnstile outcome a screening recorded (D3413): a failed token holds, the rest are signals. */
export function turnstileOf(screening: IntakeScreening): SpoolTurnstile {
  if (screening.holdReasons.includes('TURNSTILE_FAILED')) return 'failed';
  if (screening.signals.includes('TURNSTILE_UNAVAILABLE')) return 'unavailable';
  if (screening.signals.includes('TURNSTILE_MISSING')) return 'missing';
  if (screening.signals.includes('TURNSTILE_DISABLED')) return 'disabled';
  return 'passed';
}

/** The spool entry of a submit the intake could not place. */
export function spoolEntryOf({ scope, draft, signals, screening }: SpoolSource): SpoolEntry {
  return {
    scope,
    draft: heldDraftOf(draft),
    quoteHash: quoteHashOf(draft.quoteToken),
    receivedAt: signals.receivedAt,
    turnstile: turnstileOf(screening),
    holdReasons: [...screening.holdReasons],
    signals: [...screening.signals],
  };
}

/**
 * The sender a replay names: none. A replay never counts a bucket (its screening is the stored one), so the sender is
 * never read and the spool does not keep the buyer's address.
 */
const SPOOL_REPLAY_CLIENT: IntakeClient = { ip: null, signer: 'spool-replay' };

/** The request signals a replay of `entry` runs with: its arrival, no sender and no Turnstile token. */
export const replaySignalsOf = (entry: SpoolEntry): IntakeRequestSignals => ({
  client: SPOOL_REPLAY_CLIENT,
  receivedAt: entry.receivedAt,
});

/** The replay mode of `entry`: verified at its arrival, screened as it was at submit time (D3424). */
export const replayOf = (entry: SpoolEntry): SpoolReplay => ({
  receivedAt: entry.receivedAt,
  screening: { holdReasons: entry.holdReasons, signals: entry.signals },
});

/** Stream field names: the entry's version and its JSON body. */
const FIELD = { version: 'v', entry: 'e' } as const;

/** The stream fields of `entry`, as `XADD` takes them: name, value, name, value. */
export function spoolFieldsOf(entry: SpoolEntry): string[] {
  const body = { ...entry, receivedAt: entry.receivedAt.toISOString() };
  return [FIELD.version, INTAKE_SPOOL_ENTRY_VERSION, FIELD.entry, JSON.stringify(body)];
}

const QUOTE_HASH = /^[0-9a-f]{64}$/;

/** An id branded by `brand`; a value the brand refuses is a parse issue, never a throw. */
const brandedId = <T>(brand: (value: string) => T) =>
  z.string().transform((value, context) => {
    try {
      return brand(value);
    } catch (error: unknown) {
      if (!(error instanceof DomainError)) throw error;
      context.addIssue({ code: 'custom', message: error.code });
      return z.NEVER;
    }
  });

const entrySchema = z.object({
  scope: z.object({ businessId: brandedId(toBusinessId), storeId: brandedId(toStoreId) }),
  draft: publicOrderDraftSchema,
  quoteHash: z.string().regex(QUOTE_HASH),
  receivedAt: z.iso.datetime().transform((text) => new Date(text)),
  turnstile: z.enum(['passed', 'failed', 'unavailable', 'missing', 'disabled']),
  holdReasons: z.array(z.enum(INTAKE_HOLD_REASONS)),
  signals: z.array(z.enum(INTAKE_SIGNAL_FLAGS)),
});

/** Stream fields come as name, value pairs. */
const PAIR = 2;

function fieldValue(fields: readonly string[], name: string): string | undefined {
  const index = fields.findIndex((field, position) => position % PAIR === 0 && field === name);
  return index === -1 ? undefined : fields[index + 1];
}

function parsedBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error: unknown) {
    // Text that is not JSON was not written by this codec: the entry cannot be read back.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/**
 * The entry behind a stream entry's fields, or `null` when it was not written by this codec version, does not parse,
 * or names a quote hash that is not its own token's. Every field is checked again: the key is shared with whatever
 * else can write to Valkey.
 */
export function spoolEntryFromFields(fields: readonly string[]): SpoolEntry | null {
  if (fieldValue(fields, FIELD.version) !== INTAKE_SPOOL_ENTRY_VERSION) return null;
  const parsed = entrySchema.safeParse(parsedBody(fieldValue(fields, FIELD.entry) ?? ''));
  if (!parsed.success) return null;
  const { draft, ...rest } = parsed.data;
  if (quoteHashOf(draft.quoteToken) !== rest.quoteHash) return null;
  return { ...rest, draft: heldDraftOf(draft) };
}
