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
import { contentTypeBucketOf, JsonRefusalSignals } from './require-json.signals';

/** Methods that change nothing; a cross-site page may send them, and they carry no body. */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
const JSON_TYPE = /^application\/json\s*(?:;|$)/iu;
/** The route label of a request Express matched to no route (never seen behind a controller). */
const UNKNOWN_ROUTE = 'unknown';

/** One for the process, so the log limit holds across every guarded controller. */
const SIGNALS = new JsonRefusalSignals();

/** The part of the HTTP request the guard and its filter read. */
interface TypedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  /** Express's matched route; its `path` is the template (`/orders/confirm/:id`), never the URL. */
  readonly route?: { readonly path?: unknown };
}

const contentTypeOf = ({ headers }: TypedRequest): string | undefined => {
  const header = headers['content-type'];
  return typeof header === 'string' ? header : undefined;
};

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
    const request = context.switchToHttp().getRequest<TypedRequest>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
    const type = contentTypeOf(request);
    if (type !== undefined && JSON_TYPE.test(type)) return true;
    throw new JsonRequiredError();
  }
}

/** The path without its query string, which may quote a filter value. */
const pathOf = (url: string): string => url.split('?')[0] ?? url;

/**
 * Answers a {@link JsonRequiredError} with 415 and its stable code, and leaves its trace through
 * {@link JsonRefusalSignals}: the route template (never the URL), the method and the content-type bucket.
 */
@Catch(JsonRequiredError)
export class JsonRequiredFilter implements ExceptionFilter<JsonRequiredError> {
  catch(error: JsonRequiredError, host: ArgumentsHost): void {
    const { req, res } = parseContext(host);
    const request: TypedRequest = req;
    const route = typeof request.route?.path === 'string' ? request.route.path : UNKNOWN_ROUTE;
    const method = request.method.toUpperCase();
    SIGNALS.record({ route, method, contentType: contentTypeBucketOf(contentTypeOf(request)) });
    const status = HttpStatus.UNSUPPORTED_MEDIA_TYPE;
    res.status(status).json({ statusCode: status, code: error.code, message: error.code, path: pathOf(request.url) });
  }
}

/**
 * Puts {@link RequireJsonGuard} and its filter on every route of a REST controller. Per controller, never global:
 * the delivery-pricing CSV import takes a raw body.
 */
export function RequireJson(): ClassDecorator {
  return applyDecorators(UseGuards(RequireJsonGuard), UseFilters(JsonRequiredFilter));
}
