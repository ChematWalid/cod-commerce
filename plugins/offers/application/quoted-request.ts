import { type QuoteRequest, type QuoteRequestInput, quoteRequestSchema } from '@cod/shared';
import { InvalidQuoteRequestError } from '../domain/errors';
import type { TokenCart } from './quote-signer';

/** The request parsed: phone in E.164, unknown keys such as a body `storeId` stripped (D2408, D2418). */
export function parseRequest(raw: QuoteRequestInput): QuoteRequest {
  const parsed = quoteRequestSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidQuoteRequestError();
  return parsed.data;
}

export const tokenCartOf = (request: QuoteRequest): TokenCart => ({
  channel: request.channel,
  lines: request.lines,
  destination: request.destination ?? null,
  codes: request.codes ?? [],
  phone: request.phone ?? null,
  addons: request.addons,
});
