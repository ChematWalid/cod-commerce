import { ServerFaultFilter } from '@cod/plugin-tenancy';
import { studyBodySchema } from '@cod/shared';
import type { ArgumentsHost } from '@nestjs/common';
import type { ConfigService } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parsed, SimulatorRestErrorFilter } from '../../api/error-mapping';
import {
  StudiesFullError,
  StudyInputError,
  StudyKeyRequiredError,
  StudyKeyReusedError,
  StudyNotFoundError,
} from '../../domain/errors';
import { INPUTS } from '../fakes/studies-world';

vi.mock('@vendure/core', async (original) => ({
  ...(await original<object>()),
  parseContext: (host: { res: unknown }) => ({ res: host.res }),
}));

function answerOf(error: Error): { status?: number; body?: unknown } {
  const answer: { status?: number; body?: unknown } = {};
  const res = {
    status(status: number) {
      answer.status = status;
      return this;
    },
    json(body: unknown) {
      answer.body = body;
    },
  };
  new SimulatorRestErrorFilter({} as ConfigService).catch(error, { res } as unknown as ArgumentsHost);
  return answer;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the simulator REST errors', () => {
  it.each([
    [new StudyInputError(['name']), 400, { code: 'simulation.invalid-input', fields: ['name'] }],
    [new StudyNotFoundError(), 404, { code: 'simulation.not-found' }],
    [new StudiesFullError(), 409, { code: 'simulation.full' }],
    [new StudyKeyRequiredError(), 400, { code: 'simulation.idempotency-key-required' }],
    [new StudyKeyReusedError(), 422, { code: 'simulation.idempotency-key-reused' }],
  ])('answer %s with its status and stable code', (error, status, body) => {
    const answer = answerOf(error);

    expect(answer).toEqual({ status, body: { statusCode: status, ...body } });
  });

  it('leave a fault to the filter that hides its text', () => {
    const hidden = vi.spyOn(ServerFaultFilter.prototype, 'catch').mockReturnValue(undefined);
    const fault = new Error('duplicate key value');

    const answer = answerOf(fault);

    expect(answer).toEqual({});
    expect(hidden).toHaveBeenCalledWith(fault, expect.anything());
  });

  it('name each refused field, never its value', () => {
    const body = { name: ' ', inputs: { ...INPUTS, buyPrice: -7, usdRate: 'x' } };

    const attempt = (): unknown => parsed(studyBodySchema, body);

    expect(attempt).toThrow(
      expect.objectContaining({ fields: ['name', 'inputs.buyPrice', 'inputs.usdRate'] }) as Error,
    );
  });

  it('name each unknown key where it stands', () => {
    const body = { name: 'Lamp', businessId: '1', storeId: '2', inputs: { ...INPUTS, margin: 3 } };

    const attempt = (): unknown => parsed(studyBodySchema, body);

    expect(attempt).toThrow(expect.objectContaining({ fields: ['inputs.margin', 'businessId', 'storeId'] }) as Error);
  });
});
