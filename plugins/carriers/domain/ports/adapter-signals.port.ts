/** What the adapter may ask the carrier for. */
export const ADAPTER_OPERATIONS = [
  'check',
  'create',
  'validate',
  'find',
  'cancel',
  'places',
  'prices',
  'webhook',
  'statuses',
  'labels',
] as const;
/** One of the {@link ADAPTER_OPERATIONS}. */
export type AdapterOperation = (typeof ADAPTER_OPERATIONS)[number];

/** What can be wrong with an answer: its shape, a place name we do not find in it, or a price. */
export const ADAPTER_PROBLEMS = ['answer_unreadable', 'place_unmatched', 'price_unreadable'] as const;
/** One of the {@link ADAPTER_PROBLEMS}. */
export type AdapterProblem = (typeof ADAPTER_PROBLEMS)[number];

/** Where the adapter reports what it could not use. It never throws and never gets an answer's text. */
export interface AdapterSignals {
  problem(seen: {
    readonly system: string;
    readonly operation: AdapterOperation;
    readonly problem: AdapterProblem;
    /** The HTTP status, when the answer itself was the problem. */
    readonly status?: number;
  }): void;
}
