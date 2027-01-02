import type { IncomingHttpHeaders } from 'node:http';
import { REQUEST_ERROR_CODES } from '@cod/shared';
import { type ArgumentsHost, HttpStatus } from '@nestjs/common';
import { parseContext } from '@vendure/core';
import { contentTypeBucketOf, JsonRefusalSignals } from './json-refusal.signals';

const UNKNOWN_ROUTE = 'unknown';
const SIGNALS = new JsonRefusalSignals();

interface RefusedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: IncomingHttpHeaders;
  readonly route?: { readonly path?: unknown };
}

const pathOf = (url: string): string => url.split('?')[0] ?? url;

/** A write that does not say JSON (D6363). */
export class JsonRequiredError extends Error {
  readonly code = REQUEST_ERROR_CODES.JSON_REQUIRED;

  constructor() {
    super(REQUEST_ERROR_CODES.JSON_REQUIRED);
    this.name = 'JsonRequiredError';
  }
}

/** Whether `error` was a {@link JsonRequiredError}, now answered with 415, counted and logged; a catch-all filter asks first. */
export function answeredJsonRequired(error: unknown, host: ArgumentsHost): boolean {
  if (!(error instanceof JsonRequiredError)) return false;
  const { req, res } = parseContext(host);
  const request: RefusedRequest = req;
  const route = typeof request.route?.path === 'string' ? request.route.path : UNKNOWN_ROUTE;
  const contentType = contentTypeBucketOf(request.headers['content-type']);
  SIGNALS.record({ route, method: request.method.toUpperCase(), contentType });
  const status = HttpStatus.UNSUPPORTED_MEDIA_TYPE;
  res.status(status).json({ statusCode: status, code: error.code, message: error.code, path: pathOf(request.url) });
  return true;
}
