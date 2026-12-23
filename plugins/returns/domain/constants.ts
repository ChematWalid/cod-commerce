import type { ReturnState } from '@cod/shared';

/** The states that hold an order's goods for a return not finished yet: one such return per order (D5301). */
export const RETURNS_IN_PROGRESS: readonly ReturnState[] = ['planned', 'open'];

/** The code of both timeline rows of an exchange delivered while its return could not reopen (R19). */
export const EXCHANGE_CONFLICT_CODE = 'return-not-reopened';
