import type { StockCountView } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { CountDesk } from '../../api/count-desk';
import type { StockDesk } from '../../api/stock-desk';
import type { CountQuestions } from '../../application/count-questions.service';
import { CountRefusedError, StockItemNotFoundError } from '../../domain/errors';

const CTX = {} as RequestContext;
const PLACE = { itemId: '31' };
const BOX = {
  shipmentId: '81',
  units: 2,
  orderNumber: '1001',
  packedAt: '2027-01-01T09:00:00.000Z',
  company: 'Express',
};
const VIEW: StockCountView = { questions: [BOX], awaitingPickup: 0, onHand: 8 };

describe('the desk of a count', () => {
  const told: unknown[] = [];
  const asked: unknown[] = [];
  const desk = {
    seesLevels: () => true,
    run: (_ctx: RequestContext, work: (caller: object) => unknown) => work({}),
  } as unknown as StockDesk;
  const questions = {
    of: (_caller: object, place: object) => Promise.resolve(asked.push(place)).then(() => VIEW),
  } as unknown as CountQuestions;
  const counts = new CountDesk(desk, questions, {
    asked: (count) => void told.push(['asked', count]),
    changed: () => void told.push(['changed']),
    answered: () => undefined,
  });

  beforeEach(() => {
    told.length = 0;
    asked.length = 0;
  });

  it('gives the questions with the number to a member who sees levels, and counts them', async () => {
    expect(await counts.questionsOf(CTX, PLACE)).toBe(VIEW);

    expect([asked, told]).toEqual([[{ itemId: '31', seesUnits: true }], [['asked', 1]]]);
  });

  it.each([
    ['changed', [['changed']]],
    ['unanswered', []],
  ] as const)('answers a count refused as %s with what is asked now', async (refusal, signals) => {
    const refused = counts.answering(CTX, PLACE, () => Promise.reject(new CountRefusedError(refusal)));

    await expect(refused).rejects.toMatchObject({ refusal, count: VIEW });
    expect(told).toEqual(signals);
  });

  it('leaves every other refusal and every success alone', async () => {
    const gone = new StockItemNotFoundError();

    await expect(counts.answering(CTX, PLACE, () => Promise.reject(gone))).rejects.toBe(gone);
    expect(await counts.answering(CTX, PLACE, () => Promise.resolve('saved'))).toBe('saved');
    expect([asked, told]).toEqual([[], []]);
  });
});
