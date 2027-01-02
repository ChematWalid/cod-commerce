import { JsonRequiredError } from '@cod/plugin-tenancy';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AcceptsOtherBody, RequireJsonGuard } from '../../api/require-json.guard';

class Receiver {
  @AcceptsOtherBody()
  signed(): string {
    return 'signed';
  }

  plain(): string {
    return 'plain';
  }
}
const receiver = Receiver.prototype as unknown as Record<'signed' | 'plain', () => string>;

const contextOf = (
  method: string,
  contentType?: string | string[],
  type = 'http',
  handler = receiver.plain,
): ExecutionContext =>
  ({
    getType: () => type,
    getHandler: () => handler,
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

describe('RequireJsonGuard (CSRF, D4981, D6363)', () => {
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
      contextOf('POST', 'text/plain; application/json'),
      contextOf('POST', 'text/plain, application/json'),
      contextOf('POST', 'application/json, text/plain'),
      contextOf('POST', ['application/json', 'text/plain']),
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

  it('lets another body through on the one handler that says it takes it', () => {
    // Act
    const refused = [receiver.signed, receiver.plain].map(
      (handler) => refusalOf(contextOf('POST', 'text/plain', 'http', handler)) !== null,
    );

    // Assert
    expect(refused).toEqual([false, true]);
  });
});
