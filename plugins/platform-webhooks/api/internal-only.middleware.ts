import { carriesOrderLines, ORDER_BODY_LIMIT_BYTES, quietly } from '@cod/shared';
import {
  INTERNAL_AUTH_HEADERS,
  INTERNAL_AUTH_MAX_SKEW_SECONDS,
  verifyInternalRequest,
  type InternalSigningKey,
} from '@cod/shared/internal-auth';
import { type Counter, metrics } from '@opentelemetry/api';
import type { RequestHandler, Request, Response } from 'express';
import { header, readBody } from '../application/bounded-body';
import { STORE_REFUSALS_METRIC, WEBHOOK_METRICS, WEBHOOKS_METER_NAME } from '../domain/constants';

/** Who signed an accepted request, and the store, client address and country the signature covered. */
export interface InternalAuthContext {
  readonly kid: string;
  readonly storeId?: string;
  readonly clientIp?: string;
  readonly clientCountry?: string;
}

declare global {
  // Express's own extension point for request fields; a declaration merge is the only way to type `req.internalAuth`.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by the internal-only guard on a request whose signature verified. */
      internalAuth?: InternalAuthContext;
    }
  }
}

/** How {@link internalOnlyMiddleware} is configured. */
export interface InternalOnlyOptions {
  readonly keys: readonly InternalSigningKey[];
  /** The clock, in unix seconds; the system clock unless a test replaces it. */
  readonly nowSeconds?: () => number;
  readonly maxBodyBytes: number;
  /** Receives one line per rejected request: the reason, never a header value. */
  readonly log?: (message: string) => void;
}

const defaultNow = (): number => Math.floor(Date.now() / 1000);

/** The parsed JSON body, `{}` when there is none to parse, or `undefined` when it is not valid JSON. */
function parseBody(req: Request, body: Buffer): unknown {
  const mediaType = (header(req, 'content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json' || body.length === 0) {
    return {};
  }
  try {
    return JSON.parse(body.toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/** The store, client address and country the signature covers, as the receiver read them. */
function coveredFields(req: Request): Pick<InternalAuthContext, 'storeId' | 'clientIp' | 'clientCountry'> {
  const fields = {
    storeId: header(req, INTERNAL_AUTH_HEADERS.storeId),
    clientIp: header(req, INTERNAL_AUTH_HEADERS.clientIp),
    clientCountry: header(req, INTERNAL_AUTH_HEADERS.clientCountry),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

type Verdict =
  | { readonly ok: true; readonly auth: InternalAuthContext; readonly body: unknown }
  | { readonly ok: false; readonly status: 404 | 413; readonly reason: string };

const refuse = (reason: string, status: 404 | 413 = 404): Verdict => ({ ok: false, status, reason });

const TIMESTAMP = /^\d{1,12}$/;

/**
 * The cheap checks that need no body: all three headers present, a well-formed timestamp inside the clock window,
 * a known key id. Only a request that passes them has its body read, so a caller with no plausible header triple
 * cannot make the server buffer a body, nor earn a 413. These checks do not prove a signature: a caller who guesses
 * a key id and sends a current timestamp can still tell the path is guarded from a 413.
 */
function precheck(req: Request, keys: readonly InternalSigningKey[], nowSeconds: number): string | undefined {
  const kid = header(req, INTERNAL_AUTH_HEADERS.kid);
  const timestamp = header(req, INTERNAL_AUTH_HEADERS.timestamp);
  if (!kid || !timestamp || !header(req, INTERNAL_AUTH_HEADERS.signature)) {
    return 'missing';
  }
  if (!TIMESTAMP.test(timestamp)) {
    return 'malformed';
  }
  if (!keys.some((key) => key.kid === kid)) {
    return 'unknown-kid';
  }
  return Math.abs(nowSeconds - Number(timestamp)) > INTERNAL_AUTH_MAX_SKEW_SECONDS ? 'stale' : undefined;
}

async function judge(req: Request, options: InternalOnlyOptions, nowSeconds: number): Promise<Verdict> {
  // Refuse before reading a body nobody plausibly vouches for.
  const early = precheck(req, options.keys, nowSeconds);
  if (early !== undefined) {
    return refuse(early);
  }
  const limit = carriesOrderLines(req.originalUrl || req.url) ? ORDER_BODY_LIMIT_BYTES : options.maxBodyBytes;
  const body = await readBody(req, limit);
  if (body === undefined) {
    return refuse('body-too-large', 413);
  }
  const covered = coveredFields(req);
  const pathWithQuery = req.originalUrl || req.url;
  const result = verifyInternalRequest(
    { method: req.method, pathWithQuery, body, ...covered },
    req.headers as Record<string, string | undefined>,
    options.keys,
    nowSeconds,
  );
  if (!result.ok) {
    return refuse(result.reason);
  }
  const parsed = parseBody(req, body);
  return parsed === undefined
    ? refuse('malformed-json')
    : { ok: true, auth: { kid: result.kid, ...covered }, body: parsed };
}

/** A signature refusal never reaches the store guard, so it is counted here (a key mismatch shows as a rise). */
function refusalCounter(): () => void {
  let refusals: Counter | undefined;
  return () => {
    quietly(() => {
      refusals ??= metrics.getMeter(WEBHOOKS_METER_NAME).createCounter(STORE_REFUSALS_METRIC, {
        description: 'Storefront calls refused for want of a signed, active store',
      });
      refusals.add(1, { reason: 'unsigned' });
    });
  };
}

/** Every refusal by its reason, a closed set of codes: nothing the caller sent becomes a label (issue 557). */
function rejectionCounter(): (reason: string) => void {
  let rejections: Counter | undefined;
  return (reason) => {
    quietly(() => {
      rejections ??= metrics.getMeter(WEBHOOKS_METER_NAME).createCounter(WEBHOOK_METRICS.internalRejections, {
        description: 'Calls the internal-only guard refused, by reason',
      });
      rejections.add(1, { reason });
    });
  };
}

/** Every refusal is an empty body, and 404 unless the body was too large, so a caller learns nothing about the route (D112). */
function respond(res: Response, status: number): void {
  res.statusCode = status;
  if (status === 413) {
    res.setHeader('connection', 'close');
  }
  res.end();
}

/**
 * Lets a request through only when it carries a valid internal signature (D111, D112). It reads the raw body
 * (413 above the limit), verifies the signature over `req.originalUrl` (Express strips the mount prefix from
 * `req.url`), sets `req.internalAuth`, and parses an `application/json` body into `req.body` for the route.
 * Every other outcome is 404 with an empty body; the reason is logged, never a header value.
 */
export function internalOnlyMiddleware(options: InternalOnlyOptions): RequestHandler {
  const now = options.nowSeconds ?? defaultNow;
  const log = options.log ?? ((): void => undefined);
  const countRefusal = refusalCounter();
  const countRejection = rejectionCounter();
  const logRefusal = (req: Request, reason: string): void => {
    log(`rejected ${req.method} ${(req.originalUrl || req.url).split('?')[0] ?? ''}: ${reason}`);
  };

  return (req, res, next) => {
    judge(req, options, now())
      .then((verdict) => {
        if (!verdict.ok) {
          logRefusal(req, verdict.reason);
          countRejection(verdict.reason);
          if (verdict.status === 404) countRefusal();
          respond(res, verdict.status);
          return;
        }
        req.internalAuth = verdict.auth;
        req.body = verdict.body;
        // The stream is spent: tell the body parsers that follow (Nest's, Apollo's) to leave `req.body` alone.
        (req as Request & { _body?: boolean })._body = true;
        next();
      })
      .catch((error: unknown) => {
        logRefusal(req, error instanceof Error ? error.name : 'error');
        countRejection('error');
        if (!res.headersSent) {
          respond(res, 404);
        }
      });
  };
}
