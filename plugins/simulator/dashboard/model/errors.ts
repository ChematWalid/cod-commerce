import { SIMULATION_ERROR_CODES as C } from '@cod/shared';

export class SimulationApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The simulations API answered ${String(status)}`);
    this.name = 'SimulationApiError';
  }
}

const FORBIDDEN_STATUS = 403;

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'simulator.error-invalid-input',
  [C.NOT_FOUND]: 'simulator.error-not-found',
  [C.FULL]: 'simulator.error-full',
};

export const isForbidden = (error: unknown): boolean =>
  error instanceof SimulationApiError && error.status === FORBIDDEN_STATUS;

const isUnknownOutcome = (error: unknown): boolean => error instanceof Error && error.name === 'TimeoutError';

const isStudyGone = (error: unknown): boolean => error instanceof SimulationApiError && error.code === C.NOT_FOUND;

function errorMessageIdOf(error: unknown): string {
  if (isForbidden(error)) return 'simulator.error-forbidden';
  const code = error instanceof SimulationApiError ? error.code : undefined;
  return (code === undefined ? undefined : CODE_MESSAGE_IDS[code]) ?? 'simulator.error-generic';
}

export interface FailedChange {
  readonly mayHaveSaved: boolean;
  readonly toastId: string | null;
  readonly closesEditor: boolean;
}

export function failedChangeOf(error: unknown): FailedChange {
  if (isUnknownOutcome(error)) return { mayHaveSaved: true, toastId: null, closesEditor: false };
  return { mayHaveSaved: false, toastId: errorMessageIdOf(error), closesEditor: isStudyGone(error) };
}
