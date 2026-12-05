/** What a matching rule did (D4603): `to_spam` held the submit, `accept` let it through, `flag` marked it risky. */
export type RuleMatchAction = 'to_spam' | 'flag' | 'accept';

/** How a backtest ended: answered, refused for the caller's grants, or failed. */
export type BacktestOutcome = 'ok' | 'refused' | 'failed';

/** The spam use cases' operational signals (issue 507): counts and timings only, never who or which store. */
export interface SpamSignals {
  /** One rule matched a submit with `action`. */
  ruleMatched(action: RuleMatchAction): void;
  /** A backtest ended with `outcome` after `seconds`. */
  backtestEnded(outcome: BacktestOutcome, seconds: number): void;
}
