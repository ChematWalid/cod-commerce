import { promisify } from 'node:util';
import { brotliDecompress, gunzip, inflate } from 'node:zlib';
import type { Request, RequestHandler, Response } from 'express';
import { header, readBody } from '../application/bounded-body';

type Decoder = (input: Buffer, options: { maxOutputLength: number }) => Promise<Buffer>;

const DECODERS: Readonly<Record<string, Decoder>> = {
  gzip: promisify(gunzip),
  deflate: promisify(inflate),
  br: promisify(brotliDecompress),
};

/** A compressed body may be this many times the limit on the wire; what counts is its size once inflated. */
const COMPRESSED_FACTOR = 2;

const ERR_BUFFER_TOO_LARGE = 'ERR_BUFFER_TOO_LARGE';

/** How {@link rawBodyMiddleware} is configured. */
export interface RawBodyOptions {
  /** The most bytes of body, after decompression. */
  readonly limit: number;
  /** Receives one line per refused request: the reason, never a header or body value. */
  readonly log?: (message: string) => void;
}

/** `/webhooks/:provider` without the account key after it: that key is what lets a sender in. */
const providerPathOf = (req: Request): string => {
  const [path = ''] = (req.originalUrl || req.url).split('?');
  return path.split('/').slice(0, 3).join('/');
};

function refuse(res: Response, status: 413 | 415 | 400): void {
  res.statusCode = status;
  if (status === 413) res.setHeader('connection', 'close');
  res.end();
}

/** The decoded body, `undefined` when it inflates past the limit, or `null` when the encoding is not valid. */
async function decode(body: Buffer, encoding: string, limit: number): Promise<Buffer | undefined | null> {
  const decoder = DECODERS[encoding];
  if (decoder === undefined) return body;
  try {
    return await decoder(body, { maxOutputLength: limit });
  } catch (error: unknown) {
    return (error as { code?: string }).code === ERR_BUFFER_TOO_LARGE ? undefined : null;
  }
}

/**
 * Keeps the exact bytes of a webhook body in `req.body` (D109), because a provider signs the bytes and a parsed body
 * cannot reproduce them. More than `limit` bytes, counted after decompression, answers 413 and nothing is stored; an
 * encoding other than identity, gzip, deflate or br answers 415. It marks the stream as read so Nest's own parsers,
 * which run later, leave `req.body` alone.
 */
export function rawBodyMiddleware(options: RawBodyOptions): RequestHandler {
  const log = options.log ?? ((): void => undefined);
  const refusal = (req: Request, res: Response, status: 413 | 415 | 400, reason: string): void => {
    log(`rejected ${req.method} ${providerPathOf(req)}: ${reason}`);
    refuse(res, status);
  };

  return (req, res, next) => {
    const encoding = (header(req, 'content-encoding') ?? 'identity').trim().toLowerCase();
    const compressed = DECODERS[encoding] !== undefined;
    if (!compressed && encoding !== 'identity') {
      refusal(req, res, 415, 'unsupported-encoding');
      return;
    }
    readBody(req, compressed ? options.limit * COMPRESSED_FACTOR : options.limit)
      .then(async (wire) => {
        const body = wire === undefined ? undefined : await decode(wire, encoding, options.limit);
        if (body === undefined) {
          refusal(req, res, 413, 'body-too-large');
          return;
        }
        if (body === null) {
          refusal(req, res, 400, 'bad-encoding');
          return;
        }
        req.body = body;
        (req as Request & { _body?: boolean })._body = true;
        next();
      })
      .catch((error: unknown) => {
        log(`rejected ${req.method}: ${error instanceof Error ? error.name : 'error'}`);
        if (!res.headersSent) refuse(res, 400);
      });
  };
}
