export const PROFIT_METER_NAME = 'cod-platform';
export const PROFIT_METRICS = {
  reports: 'profit_reports_total',
  duration: 'profit_report_duration_seconds',
} as const;
export const PROFIT_DURATION_BUCKETS_S = [0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 30];
export const PROFIT_TARGET_S = 3;
export const PROFIT_SPAN = 'profit.report';
export const PROFIT_FAILURE_MAX_LENGTH = 200;
export const PROFIT_STATEMENT_MAX_MS = 20_000;
export const PROFIT_RUNS_PER_BUSINESS = 3;
export const PROFIT_BUSY_RETRY_S = 5;
