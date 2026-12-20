import { REQUEST_ERROR_CODES } from '@cod/shared';
import type { ArgumentsHost, ExecutionContext } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JsonRequiredError, JsonRequiredFilter, RequireJsonGuard } from '../../api/require-json.guard';

const contextOf = (method: string, contentType?: string, type = 'http'): ExecutionContext =>
  ({
    getType: () => type,
    switchToHttp: () => ({
      getRequest: () => ({ method, headers: contentType === undefined ? {} : { 'content-type': contentType } }),
    }),
  }) as unknown as ExecutionContext;

const refusalOf = (context: ExecutionContext): unknown => {
  try {
    new RequireJsonGuard().canActivate(context);
    return null;
  } catch (error: unknown) {
    return error;
  }
};

describe('RequireJsonGuard (CSRF, D4981)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lets safe methods through whatever their content type', () => {
    // Act
    const passed = ['GET', 'HEAD', 'OPTIONS', 'get'].map((method) => refusalOf(contextOf(method, 'text/plain')));

    // Assert
    expect(passed).toEqual([null, null, null, null]);
  });

  it('lets a write through when it says JSON, with or without parameters', () => {
    // Act
    const passed = ['application/json', 'Application/JSON; charset=utf-8', 'application/json;charset=utf-8'].map(
      (type) => refusalOf(contextOf('POST', type)),
    );

    // Assert
    expect(passed).toEqual([null, null, null]);
  });

  it('refuses a write with no type, a form, plain text or a JSON look-alike', () => {
    // Act
    const refused = [
      contextOf('POST'),
      contextOf('POST', 'application/x-www-form-urlencoded'),
      contextOf('DELETE', 'text/plain'),
      contextOf('PATCH', 'multipart/form-data; boundary=x'),
      contextOf('PUT', 'application/jsonp'),
      contextOf('PATCH', 'application/json-patch+json'),
      contextOf('DELETE'),
    ].map(refusalOf);

    // Assert
    for (const error of refused) expect(error).toBeInstanceOf(JsonRequiredError);
  });

  it('leaves GraphQL and other transports alone', () => {
    // Act
    const passed = refusalOf(contextOf('POST', undefined, 'graphql'));

    // Assert
    expect(passed).toBeNull();
  });

  it('answers the refusal with 415 and the shared code, without the query string, and logs its route template', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const request = {
      url: '/orders/confirm/1?x=0555',
      method: 'post',
      headers: { 'content-type': 'text/plain' },
      route: { path: '/orders/confirm/:id' },
    };
    const sent: { status?: number; body?: unknown } = {};
    const res = {
      status: (status: number) => {
        sent.status = status;
        return {
          json: (body: unknown) => {
            sent.body = body;
          },
        };
      },
    };
    const host = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => res }),
    } as unknown as ArgumentsHost;

    // Act
    new JsonRequiredFilter().catch(new JsonRequiredError(), host);

    // Assert
    expect(sent).toEqual({
      status: 415,
      body: {
        statusCode: 415,
        code: REQUEST_ERROR_CODES.JSON_REQUIRED,
        message: REQUEST_ERROR_CODES.JSON_REQUIRED,
        path: '/orders/confirm/1',
      },
    });
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown)).toEqual([
      { event: 'request.json-required', route: '/orders/confirm/:id', method: 'POST', contentType: 'text' },
    ]);
  });
});
