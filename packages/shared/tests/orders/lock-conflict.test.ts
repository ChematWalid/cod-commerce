import { describe, expect, it } from 'vitest';
import { isLockConflict, lockConflictCodeOf } from '../../src/orders/lock-conflict';

/** An error of SQLSTATE `code` as node-postgres throws it. */
const pgError = (code: string): Error => Object.assign(new Error('refused'), { code });

describe('isLockConflict (#607)', () => {
  it.each(['40P01', '40001', '55P03'])(
    'recognises SQLSTATE %s on the error, its driver error and its cause',
    (code) => {
      // Arrange
      const wrappedByTypeorm = Object.assign(new Error('query failed'), { driverError: pgError(code) });
      const nested = new Error('the move failed', {
        cause: new Error('the query failed', { cause: wrappedByTypeorm }),
      });

      // Act and assert
      expect([pgError(code), wrappedByTypeorm, nested].map(isLockConflict)).toEqual([true, true, true]);
      expect(lockConflictCodeOf(nested)).toBe(code);
    },
  );

  it('does not recognise another SQLSTATE, a statement timeout included, or a plain error', () => {
    // Act and assert
    expect([pgError('23505'), pgError('57014'), new Error('40P01')].map(isLockConflict)).toEqual([false, false, false]);
    expect(lockConflictCodeOf(pgError('23505'))).toBeUndefined();
  });

  it('does not recognise a value that is not an error', () => {
    // Act and assert
    expect([null, undefined, '40P01', 40001].map(isLockConflict)).toEqual([false, false, false, false]);
  });

  it('ends on an error that is its own cause', () => {
    // Arrange
    const looped = new Error('looped');
    looped.cause = looped;

    // Act and assert
    expect(isLockConflict(looped)).toBe(false);
  });
});
