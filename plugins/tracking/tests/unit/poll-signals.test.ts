import { toBusinessId } from '@cod/shared';
import type { Attributes, Meter } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRACKING_METRICS as M } from '../../domain/constants';
import { pollSignalsOn } from '../../infrastructure/polling/poll.signals';

const ACCOUNT = { accountId: '7', businessId: toBusinessId('9'), system: 'ecotrack' };

function recording() {
  const added: [string, Attributes][] = [];
  const createCounter = (name: string) => ({
    add: (_value: number, attributes: Attributes) => void added.push([name, attributes]),
  });
  return { added, signals: pollSignalsOn(() => ({ createCounter }) as unknown as Meter) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('polling signals', () => {
  it('counts each question and each parcel by carrier and result only', () => {
    const { added, signals } = recording();

    signals.asked({ account: ACCOUNT, result: 'answered', why: 'none' });
    signals.checked('ecotrack', 'moved');

    expect(added).toEqual([
      [M.polls, { carrier_system: 'ecotrack', result: 'answered' }],
      [M.polledParcels, { carrier_system: 'ecotrack', result: 'moved' }],
    ]);
  });

  it('logs a question without an answer and a fault of ours, with ids and codes', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockReturnValue(undefined);
    const error = vi.spyOn(Logger, 'error').mockReturnValue(undefined);
    const { signals } = recording();
    const ref = { businessId: '9', accountId: '7', system: 'ecotrack' };

    // Act
    signals.asked({ account: ACCOUNT, result: 'failed', why: 'no_answer' });
    signals.faulted({ account: ACCOUNT, parcelId: '5', error: 'TypeError' });

    // Assert
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      event: 'tracking.poll.unanswered',
      ...ref,
      result: 'failed',
      why: 'no_answer',
    });
    expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toEqual({
      event: 'tracking.poll.faulted',
      ...ref,
      parcelId: '5',
      error: 'TypeError',
    });
  });

  it('never lets a broken meter reach the poll', () => {
    const signals = pollSignalsOn(() => {
      throw new Error('no meter');
    });

    expect(() => {
      signals.checked('ecotrack', 'same');
    }).not.toThrow();
  });
});
