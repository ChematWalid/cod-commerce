import { isSnowflake, SNOWFLAKE_EPOCH_MS } from '@cod/shared';
import { SEARCH_MAX_DAYS } from './constants';

/** The worker's 10 bits and the sequence's 12, which follow the time in an id of ours. */
const BITS_AFTER_TIME = 22n;
const DAY_MS = 86_400_000;
const ISO_DAY_LENGTH = 10;

/**
 * The day before `reference` was made (UTC, `Y-m-d`), from which the carrier's list surely holds its parcel whatever
 * the carrier's time zone; null when the reference is no id of ours, or too old for the list to prove anything.
 */
export function parcelSearchOf(reference: string, now: Date): string | null {
  if (!isSnowflake(reference)) return null;
  const madeAt = SNOWFLAKE_EPOCH_MS + Number(BigInt(reference) >> BITS_AFTER_TIME);
  if (now.getTime() - madeAt > SEARCH_MAX_DAYS * DAY_MS) return null;
  return new Date(madeAt - DAY_MS).toISOString().slice(0, ISO_DAY_LENGTH);
}
