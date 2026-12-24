import { DomainError, MOVE_CONFLICT_CODE, RETURN_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { BulkProcessService } from '../../application/bulk-process.service';
import { ReturnRefusalError } from '../../domain/errors';

class OtherError extends DomainError {
  constructor(readonly code: string) {
    super(code);
  }
}

describe('bulk processing (D5306)', () => {
  it('answers every return in turn, one at a time, and says no more than a code of ours', async () => {
    // Arrange
    let running = 0;
    const failures: Record<string, Error> = {
      2: new ReturnRefusalError(C.ALREADY_PROCESSED),
      3: new Error('duplicate key value (phone)=(+213555000001)'),
      4: new OtherError(MOVE_CONFLICT_CODE),
      5: new OtherError('outbox.payload-rejected'),
    };
    const processWhole = vi.fn(async (_ctx: string, id: string) => {
      running += 1;
      expect(running).toBe(1);
      await Promise.resolve();
      running -= 1;
      const failure = failures[id];
      if (failure !== undefined) throw failure;
      return { id, lines: [] };
    });

    // Act
    const answer = await new BulkProcessService({ processWhole }).process(
      'ctx',
      ['1', '2', '3', '4', '5', '6'],
      'damaged',
    );

    // Assert
    expect(answer).toEqual({
      results: [
        { id: '1', status: 'done' },
        { id: '2', status: 'failed', code: C.ALREADY_PROCESSED },
        { id: '3', status: 'failed', code: C.INTERNAL },
        { id: '4', status: 'failed', code: MOVE_CONFLICT_CODE },
        { id: '5', status: 'failed', code: C.INTERNAL },
        { id: '6', status: 'done' },
      ],
    });
    expect(processWhole.mock.calls).toEqual(['1', '2', '3', '4', '5', '6'].map((id) => ['ctx', id, 'damaged']));
  });
});
