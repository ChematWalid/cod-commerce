import { FAILURE_TEXT_IDS, FINANCE_ERROR_CODES, requestFailureOf } from '@cod/shared';

export class ProfitApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The profit API answered ${String(status)}`);
    this.name = 'ProfitApiError';
  }
}

const CODE_IDS: Readonly<Record<string, string>> = {
  [FINANCE_ERROR_CODES.INVALID_INPUT]: 'profit.days-invalid',
  [FINANCE_ERROR_CODES.STORE_NOT_FOUND]: 'profit.store-not-found',
  [FINANCE_ERROR_CODES.PRODUCT_NOT_FOUND]: 'profit.product-not-found',
  [FINANCE_ERROR_CODES.RANGE_TOO_LARGE]: 'profit.range-too-large',
};

const codeOf = (error: unknown): string => (error instanceof ProfitApiError ? (error.code ?? '') : '');

export function errorIdOf(error: unknown): string {
  const failure = requestFailureOf(error);
  return failure === undefined ? (CODE_IDS[codeOf(error)] ?? FAILURE_TEXT_IDS.unknown) : FAILURE_TEXT_IDS[failure];
}

export const mayRetry = (error: unknown): boolean =>
  requestFailureOf(error) !== 'forbidden' && CODE_IDS[codeOf(error)] === undefined;
