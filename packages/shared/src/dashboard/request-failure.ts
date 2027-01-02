/** Why a dashboard's request failed before its API could say anything of its own. */
export type RequestFailure = 'offline' | 'no-answer' | 'store-switched' | 'too-many' | 'forbidden';

const BY_NAME: Readonly<Record<string, RequestFailure>> = {
  TimeoutError: 'no-answer',
  StoreSwitchedError: 'store-switched',
};
const BY_STATUS: Readonly<Record<number, RequestFailure>> = { 403: 'forbidden', 429: 'too-many' };

export function requestFailureOf(error: unknown): RequestFailure | undefined {
  if (!(error instanceof Error)) return undefined;
  const byName = error instanceof TypeError ? 'offline' : BY_NAME[error.name];
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  return byName ?? (status === undefined ? undefined : BY_STATUS[status]);
}
