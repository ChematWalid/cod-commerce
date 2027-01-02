import { REQUEST_ERROR_CODES } from '@cod/shared';
import type { ArgumentsHost } from '@nestjs/common';
import { type ConfigService, Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answeredJsonRequired, JsonRequiredError } from '../../api/json-required';
import { ServerFaultFilter } from '../../api/server-fault';

const REQUEST = {
  url: '/orders/confirm/1?x=0555',
  method: 'post',
  headers: { 'content-type': 'text/plain' },
  route: { path: '/orders/confirm/:id' },
};
const REFUSED = {
  status: 415,
  body: {
    statusCode: 415,
    code: REQUEST_ERROR_CODES.JSON_REQUIRED,
    message: REQUEST_ERROR_CODES.JSON_REQUIRED,
    path: '/orders/confirm/1',
  },
};

function hostRecording(): { host: ArgumentsHost; sent: { status?: number; body?: unknown } } {
  const sent: { status?: number; body?: unknown } = {};
  const res = {
    status(status: number) {
      sent.status = status;
      return this;
    },
    json(body: unknown) {
      sent.body = body;
    },
  };
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => REQUEST, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, sent };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a write refused for not saying JSON (D6363)', () => {
  it('is answered 415 with the shared code and no query string, and logged by its route template', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { host, sent } = hostRecording();

    // Act
    const answered = answeredJsonRequired(new JsonRequiredError(), host);

    // Assert
    expect(answered).toBe(true);
    expect(sent).toEqual(REFUSED);
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'request.json-required', route: '/orders/confirm/:id', method: 'POST', contentType: 'text' },
    ]);
  });

  it('is the only error answered here', () => {
    // Arrange
    const { host, sent } = hostRecording();

    // Act
    const answered = answeredJsonRequired(new Error('boom'), host);

    // Assert
    expect(answered).toBe(false);
    expect(sent).toEqual({});
  });

  it('gets the same answer from the filter every plugin maps its faults with, and never a 500', () => {
    // Arrange
    const { host, sent } = hostRecording();

    // Act
    new ServerFaultFilter({} as ConfigService).catch(new JsonRequiredError(), host);

    // Assert
    expect(sent).toEqual(REFUSED);
  });
});
