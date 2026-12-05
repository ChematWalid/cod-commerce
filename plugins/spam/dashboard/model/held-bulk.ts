import { SPAM_ERROR_CODES } from '@cod/shared';
import { SpamApiError } from './errors';

/** How a bulk action ended over its items. */
export interface BulkOutcome<Item> {
  readonly total: number;
  /** The items the action went through. */
  readonly done: number;
  /** What the done steps added up (the holds they took). */
  readonly count: number;
  /** The items refused for a reason other than being gone; their ticks stay. */
  readonly failed: readonly Item[];
  /** The first of those refusals, to say why; undefined when none. */
  readonly refusal: unknown;
}

const GONE_CODES: ReadonlySet<string> = new Set([
  SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED,
  SPAM_ERROR_CODES.HOLD_NOT_FOUND,
  SPAM_ERROR_CODES.NOT_FOUND,
]);

/** A refusal saying the hold is already handled or gone (another reviewer was first): nothing left to do there. */
const isGone = (error: unknown): boolean =>
  error instanceof SpamApiError && error.code !== undefined && GONE_CODES.has(error.code);

/**
 * Runs `step` for each item in turn: a gone hold is skipped, any other refusal is kept and the run carries on.
 * `refresh` runs once at the end, never per request, so the lists are read again once.
 */
export async function runBulk<Item>(
  items: readonly Item[],
  step: (item: Item) => Promise<number>,
  refresh: () => void,
): Promise<BulkOutcome<Item>> {
  let done = 0;
  let count = 0;
  const failed: Item[] = [];
  let refusal: unknown = undefined;
  for (const item of items) {
    try {
      count += await step(item);
      done += 1;
    } catch (error: unknown) {
      if (isGone(error)) continue;
      failed.push(item);
      refusal ??= error;
    }
  }
  refresh();
  return { total: items.length, done, count, failed, refusal };
}
