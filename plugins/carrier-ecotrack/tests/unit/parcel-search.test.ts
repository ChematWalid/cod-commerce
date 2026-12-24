import { SNOWFLAKE_EPOCH_MS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parcelSearchOf } from '../../domain/parcel-search';

const NOW = new Date('2026-12-24T12:00:00.000Z');
const WORKER_AND_SEQUENCE = 0x3f_ff_ffn;
const referenceAt = (iso: string, rest = 0n): string =>
  String((BigInt(Date.parse(iso) - SNOWFLAKE_EPOCH_MS) << 22n) | rest);

describe('parcelSearchOf', () => {
  it.each([
    ['2026-12-24T00:00:00.000Z', '2026-12-23'],
    ['2026-12-23T23:59:59.999Z', '2026-12-22'],
    ['2026-12-01T00:30:00.000Z', '2026-11-30'],
    ['2026-10-05T12:00:00.000Z', '2026-10-04'],
  ])('starts the day before a reference made at %s', (madeAt, day) => {
    expect(parcelSearchOf(referenceAt(madeAt), NOW)).toBe(day);
    expect(parcelSearchOf(referenceAt(madeAt, WORKER_AND_SEQUENCE), NOW)).toBe(day);
  });

  it('proves nothing of a reference older than 80 days', () => {
    expect(parcelSearchOf(referenceAt('2026-10-05T11:59:59.999Z'), NOW)).toBeNull();
  });

  it.each(['', 'A-1', '-5', '0', '9223372036854775808'])('knows no day of %j', (reference) => {
    expect(parcelSearchOf(reference, NOW)).toBeNull();
  });
});
