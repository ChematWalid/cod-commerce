import { describe, expect, it } from 'vitest';
import { isTransientError } from '../../domain/transient-error';

const coded = (code: string) => Object.assign(new Error('synthetic'), { driverError: { code } });

describe('isTransientError', () => {
  it.each([
    coded('40P01'),
    coded('55P03'),
    coded('08006'),
    coded('53300'),
    coded('57P01'),
    Object.assign(new Error('synthetic'), { code: 'ECONNREFUSED' }),
    new Error('Connection terminated unexpectedly'),
  ])('is true of a database that was away or busy (%o)', (error) => {
    expect(isTransientError(error)).toBe(true);
  });

  it.each([coded('23505'), coded('42703'), new TypeError('synthetic'), 'a string'])(
    'is false of what a later try would meet again (%o)',
    (error) => {
      expect(isTransientError(error)).toBe(false);
    },
  );
});
