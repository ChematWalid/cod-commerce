/** What the adapter may ask the carrier for. */
export const OPERATIONS = [
  'check',
  'create',
  'validate',
  'cancel',
  'find',
  'statuses',
  'places',
  'prices',
  'labels',
] as const;
/** One of the {@link OPERATIONS}. */
export type Operation = (typeof OPERATIONS)[number];

/** What can be wrong with an answer: its shape, a place name we do not find in it, or a price. */
export const ADAPTER_PROBLEMS = ['answer_unreadable', 'place_unmatched', 'price_unreadable'] as const;
/** One of the {@link ADAPTER_PROBLEMS}. */
export type AdapterProblem = (typeof ADAPTER_PROBLEMS)[number];

/** Where the adapter reports what it could not use. It never throws and never gets an answer's text. */
export interface EcotrackSignals {
  problem(seen: {
    readonly system: string;
    readonly operation: Operation;
    readonly problem: AdapterProblem;
    /** The HTTP status, when the answer itself was the problem. */
    readonly status?: number;
  }): void;
}
