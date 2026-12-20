import { describe, expect, it } from 'vitest';
import { pickEvenly, pickInTurn } from '../../domain/pickers';

describe('pickEvenly', () => {
  it('gives the next order to B when A has 2, B 0, C 1 open', () => {
    // Arrange
    const candidates = [
      { administratorId: '1', openCount: 2 },
      { administratorId: '2', openCount: 0 },
      { administratorId: '3', openCount: 1 },
    ];

    // Act
    const picked = pickEvenly(candidates);

    // Assert
    expect(picked?.administratorId).toBe('2');
  });

  it('breaks a tie by the lowest administrator id, compared as a number', () => {
    // Arrange
    const candidates = [
      { administratorId: '10', openCount: 1 },
      { administratorId: '9', openCount: 1 },
    ];

    // Act
    const picked = pickEvenly(candidates);

    // Assert
    expect(picked?.administratorId).toBe('9');
  });

  it('picks no one from no candidates', () => {
    // Act / Assert
    expect(pickEvenly([])).toBeUndefined();
  });
});

describe('pickInTurn', () => {
  const candidates = [
    { administratorId: '3', openCount: 0 },
    { administratorId: '1', openCount: 9 },
    { administratorId: '2', openCount: 0 },
  ];

  it('cycles A→B→C→A regardless of load', () => {
    // Arrange
    const picks: string[] = [];
    let pointer: string | null = null;

    // Act
    for (let turn = 0; turn < 4; turn += 1) {
      pointer = pickInTurn(candidates, pointer)?.administratorId ?? null;
      picks.push(pointer ?? '');
    }

    // Assert
    expect(picks).toEqual(['1', '2', '3', '1']);
  });

  it('wraps after the last id and skips a member who is no longer a candidate', () => {
    // Arrange
    const withoutOne = candidates.filter(({ administratorId }) => administratorId !== '1');

    // Act
    const picked = pickInTurn(withoutOne, '3');

    // Assert
    expect(picked?.administratorId).toBe('2');
  });

  it('takes the next id after a pointer that left the team', () => {
    // Arrange
    const withoutTwo = candidates.filter(({ administratorId }) => administratorId !== '2');

    // Act
    const picked = pickInTurn(withoutTwo, '2');

    // Assert
    expect(picked?.administratorId).toBe('3');
  });

  it('orders ids as numbers, not text', () => {
    // Arrange
    const wide = [
      { administratorId: '10', openCount: 0 },
      { administratorId: '9', openCount: 0 },
    ];

    // Act
    const picked = pickInTurn(wide, '9');

    // Assert
    expect(picked?.administratorId).toBe('10');
  });
});
