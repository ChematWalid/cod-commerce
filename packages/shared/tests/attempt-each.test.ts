import { describe, expect, it } from 'vitest';
import { attemptEach } from '../src/platform/attempt-each';

function attemptsOn(items: Iterable<number> | AsyncIterable<number>, broken: readonly number[] = []) {
  const done: number[] = [];
  const told: [number, unknown][] = [];
  const attempt = attemptEach(items, {
    work: (item) => {
      if (broken.includes(item)) return Promise.reject(new TypeError(`broken ${String(item)}`));
      done.push(item);
      return Promise.resolve();
    },
    failed: (item, error) => told.push([item, error]),
    error: (failures) => new Error(`${String(failures)} failed`),
  });
  return { attempt, done, told };
}

async function* pages(unreadable = false): AsyncGenerator<number> {
  yield* await Promise.resolve([1, 2]);
  if (unreadable) throw new Error('page away');
  yield* await Promise.resolve([3]);
}

describe('work on each of many things', () => {
  it('does all of a list and of pages read one after the other', async () => {
    // Act
    const [list, paged] = [attemptsOn([1, 2, 3]), attemptsOn(pages())];
    await Promise.all([list.attempt, paged.attempt]);

    // Assert
    expect([list.done, paged.done]).toEqual([
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect([list.told, paged.told]).toEqual([[], []]);
  });

  it('goes on past the ones that fail, tells each once, then throws with their number', async () => {
    // Act
    const { attempt, done, told } = attemptsOn(pages(), [1, 3]);

    // Assert
    await expect(attempt).rejects.toThrow('2 failed');
    expect(done).toEqual([2]);
    expect(told).toEqual([
      [1, expect.any(TypeError)],
      [3, expect.any(TypeError)],
    ]);
  });

  it('stops with the error of the one who is told, and leaves the rest undone', async () => {
    // Arrange
    const done: number[] = [];

    // Act
    const attempt = attemptEach([1, 2, 3], {
      work: (item) => (item === 2 ? Promise.reject(new TypeError('broken')) : Promise.resolve(void done.push(item))),
      failed: () => {
        throw new Error('nobody can be told');
      },
      error: (failures) => new Error(`${String(failures)} failed`),
    });

    // Assert
    await expect(attempt).rejects.toThrow('nobody can be told');
    expect(done).toEqual([1]);
  });

  it('ends with the failure of the walk itself, which is no failure of one of them', async () => {
    // Act
    const { attempt, done, told } = attemptsOn(pages(true));

    // Assert
    await expect(attempt).rejects.toThrow('page away');
    expect(done).toEqual([1, 2]);
    expect(told).toEqual([]);
  });
});
