import { REQUEST_ERROR_CODES } from '@cod/shared';
import {
  type ArgumentsHost,
  applyDecorators,
  type CanActivate,
  Catch,
  type ExceptionFilter,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { parseContext } from '@vendure/core';

/** Methods that change nothing; a cross-site page may send them, and they carry no body. */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
const JSON_TYPE = /^application\/json\s*(?:;|$)/iu;

/** The part of the HTTP request the guard reads. */
interface TypedRequest {
  readonly method: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

/**
 * A write that does not say JSON. Not an `HttpException`, so the plugins' own filters never claim it and Vendure's
 * filter never logs or reports it as a fault: {@link JsonRequiredFilter} alone answers it.
 */
export class JsonRequiredError extends Error {
  readonly code = REQUEST_ERROR_CODES.JSON_REQUIRED;

  constructor() {
    super(REQUEST_ERROR_CODES.JSON_REQUIRED);
    this.name = 'JsonRequiredError';
  }
}

/**
 * Refuses a REST write whose content type is missing or not `application/json`, a body-less one too (confirm,
 * discard): a cross-site form or a no-cors `fetch` cannot send that type without a CORS preflight, so a page on a
 * same-site subdomain cannot ride the session cookie (CSRF, D4723, D4981). GraphQL and safe methods pass.
 */
@Injectable()
export class RequireJsonGuard implements CanActivate {
  /** @throws JsonRequiredError for a write that does not say JSON */
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const { method, headers } = context.switchToHttp().getRequest<TypedRequest>();
    if (SAFE_METHODS.has(method.toUpperCase())) return true;
    const type = headers['content-type'];
    if (typeof type === 'string' && JSON_TYPE.test(type)) return true;
    throw new JsonRequiredError();
  }
}

/** The path without its query string, which may quote a filter value. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** Answers a {@link JsonRequiredError} with 415 and its stable code. */
@Catch(JsonRequiredError)
export class JsonRequiredFilter implements ExceptionFilter<JsonRequiredError> {
  catch(error: JsonRequiredError, host: ArgumentsHost): void {
    const { req, res } = parseContext(host);
    const status = HttpStatus.UNSUPPORTED_MEDIA_TYPE;
    res.status(status).json({ statusCode: status, code: error.code, message: error.code, path: pathOf(req.url) });
  }
}

/**
 * Puts {@link RequireJsonGuard} and its filter on every route of a REST controller. Per controller, never global:
 * the delivery-pricing CSV import takes a raw body.
 */
export function RequireJson(): ClassDecorator {
  return applyDecorators(UseGuards(RequireJsonGuard), UseFilters(JsonRequiredFilter));
}
