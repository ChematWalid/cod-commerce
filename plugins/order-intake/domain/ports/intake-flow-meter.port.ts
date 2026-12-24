import type { QuoteVerifyFailure } from '@cod/shared';

/** The `result` label of a token check at the submit: `ok`, or why the signer refused it. */
export type TokenCheckResult = 'ok' | QuoteVerifyFailure;

/**
 * How one run ended with one spool entry: placed or found claimed, held, refused by the spam gate, kept for a later
 * run, kept without its attempt count because Valkey refused the write (#356), moved to the dead-letter stream, or
 * `stopped` because Postgres is still down. An entry kept over several runs counts once in each.
 */
export const SPOOL_REPLAY_OUTCOMES = ['replayed', 'held', 'refused', 'kept', 'unrecorded', 'dead', 'stopped'] as const;
export type SpoolReplayOutcome = (typeof SPOOL_REPLAY_OUTCOMES)[number];

/**
 * How an abandoned send that passed the contract and the store bucket ended: written, dropped because the store sells
 * none of its variants, dropped because the variant check failed, or thrown (Postgres).
 */
export const ABANDONED_SEND_OUTCOMES = ['stored', 'unsellable', 'check_failed', 'error'] as const;
export type AbandonedSendOutcome = (typeof ABANDONED_SEND_OUTCOMES)[number];

/** What the visitor flush did with the buffered visits it read, once the run finished. */
export const VISITOR_FLUSH_OUTCOMES = ['written', 'dropped', 'over_budget'] as const;
export type VisitorFlushOutcome = (typeof VISITOR_FLUSH_OUTCOMES)[number];

/** The counters of the flows around the submit (issue 553). No method throws: a lost count never changes an answer. */
export interface IntakeFlowMeter {
  tokenChecked(result: TokenCheckResult): void;
  spoolReplayed(outcome: SpoolReplayOutcome): void;
  abandonedSent(outcome: AbandonedSendOutcome): void;
  visitorsFlushed(outcome: VisitorFlushOutcome, count: number): void;
}
