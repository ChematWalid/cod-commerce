import {
  DomainError,
  type LineProblem,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_ORDER_UNITS,
  ORDER_PLACEMENT_CODES as P,
} from '@cod/shared';
import type { ArgumentsHost } from '@nestjs/common';
import type { ConfigService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ReturnsRestErrorFilter } from '../../api/error-mapping';

class Refusal extends DomainError {
  constructor(
    readonly code: string,
    readonly lineProblems?: readonly LineProblem[],
  ) {
    super(code);
  }
}

function answerTo(error: DomainError): Record<string, unknown> {
  const written: { body?: Record<string, unknown> } = {};
  const res = { status: () => ({ json: (body: Record<string, unknown>) => (written.body = body) }) };
  const req = { t: (key: string, variables: object) => `${key} ${JSON.stringify(variables)}` };
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getArgs: () => [req, res],
  } as unknown as ArgumentsHost;
  new ReturnsRestErrorFilter({} as ConfigService).catch(error, host);
  return written.body ?? {};
}

describe('what an exchange refused by order-ops carries', () => {
  it('names the refused lines and why', () => {
    const lineProblems: LineProblem[] = [{ variantId: '90', reason: 'choice-needed' }];

    expect(answerTo(new Refusal(P.PACK_REFUSED, lineProblems))).toMatchObject({ code: P.PACK_REFUSED, lineProblems });
  });

  it.each([
    [P.TOO_MANY_UNITS, MAX_ORDER_UNITS],
    [P.TOO_MANY_PRODUCTS, MAX_ORDER_PACKED_PRODUCTS],
  ])('gives the message of %s its limit', (code, limit) => {
    const { message } = answerTo(new Refusal(code));

    expect(message).toContain(JSON.stringify({ max: String(limit) }));
  });

  it('names the line of any refusal about one', () => {
    const lineProblems: LineProblem[] = [{ variantId: '7', reason: 'not-available' }];

    expect(answerTo(new Refusal(P.OUT_OF_STOCK, lineProblems))).toMatchObject({ lineProblems });
  });

  it('adds nothing to any other refusal', () => {
    expect(Object.keys(answerTo(new Refusal(P.OUT_OF_STOCK)))).toEqual(['statusCode', 'code', 'message']);
  });
});
