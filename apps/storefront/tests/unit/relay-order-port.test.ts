import { STOREFRONT_RELAY_PATHS, type PublicOrderDraftInput } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { relayOrderPort } from '../../src/checkout/relay-order-port';
import { acceptedOrderFixture, publicQuoteFixture } from '../support/storefront-fixtures';

const DRAFT = { quoteToken: 'token-fixture' } as PublicOrderDraftInput;
const ACCEPTED = acceptedOrderFixture();

function portAnswering(response: Response | Error) {
  const fetchImpl = vi.fn<typeof fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  return { port: relayOrderPort(fetchImpl), fetchImpl };
}

describe('relay order port', () => {
  it('posts the draft as same-origin JSON and reads an accepted order', async () => {
    // Arrange
    const { port, fetchImpl } = portAnswering(Response.json(ACCEPTED, { status: 201 }));
    // Act
    const answer = await port.post(DRAFT);
    // Assert
    expect(answer).toEqual({ kind: 'accepted', accepted: ACCEPTED });
    expect(fetchImpl).toHaveBeenCalledWith(STOREFRONT_RELAY_PATHS.orders, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(DRAFT),
    });
  });

  it('reads a 409 as a mismatch with the server quote and the Date of the answer', async () => {
    const quote = publicQuoteFixture({ total: 6100 });
    const date = 'Sat, 28 Nov 2026 10:01:00 GMT';
    const conflict = Response.json({ code: 'QUOTE_MISMATCH', quote }, { status: 409, headers: { date } });
    const { port } = portAnswering(conflict);
    expect(await port.post(DRAFT)).toEqual({ kind: 'mismatch', quote, serverDate: date });
  });

  it.each<[string, Record<string, string>]>([
    ['no Date', {}],
    ['an unreadable Date', { date: 'not a date' }],
  ])('reads a 409 with %s as a mismatch without a server date', async (_name, headers) => {
    const quote = publicQuoteFixture({ total: 6100 });
    const { port } = portAnswering(Response.json({ code: 'QUOTE_MISMATCH', quote }, { status: 409, headers }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'mismatch', quote, serverDate: null });
  });

  it('reads a 202 as a spooled submit', async () => {
    const { port } = portAnswering(Response.json({ status: 'received' }, { status: 202 }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'spooled' });
  });

  it('reads a coded 409 QUOTE_USED as a spent quote', async () => {
    const { port } = portAnswering(Response.json({ code: 'QUOTE_USED' }, { status: 409 }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'quote_used' });
  });

  it('reads a 429 as throttled for the seconds of its Retry-After', async () => {
    const { port } = portAnswering(new Response(null, { status: 429, headers: { 'retry-after': '30' } }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'throttled', retryAfterSeconds: 30 });
  });

  it('drops a Retry-After above the relay bound, as the relay does', async () => {
    const { port } = portAnswering(new Response(null, { status: 429, headers: { 'retry-after': '99999' } }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'throttled', retryAfterSeconds: null });
  });

  it('reads a 429 without a usable Retry-After as throttled without a wait', async () => {
    const { port } = portAnswering(new Response(null, { status: 429 }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'throttled', retryAfterSeconds: null });
  });

  it.each([400, 422])('reads a %d as a refusal', async (status) => {
    const { port } = portAnswering(Response.json({ code: 'order.invalid-draft' }, { status }));
    expect(await port.post(DRAFT)).toEqual({ kind: 'refused' });
  });

  it.each<[string, Response | Error]>([
    ['a network error', new TypeError('fetch failed')],
    ['a 502', new Response(null, { status: 502 })],
    ['an accepted body off contract', Response.json({ id: 'x' }, { status: 201 })],
    ['a 409 without a quote', Response.json({ code: 'QUOTE_MISMATCH' }, { status: 409 })],
    ['a 202 off contract', Response.json({ status: 'queued' }, { status: 202 })],
  ])('reads %s as a failure and logs it', async (_name, response) => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { port } = portAnswering(response);
    // Act + Assert
    expect(await port.post(DRAFT)).toEqual({ kind: 'failed' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('storefront.checkout.order_failed'));
    warn.mockRestore();
  });

  it('reads the gate refusal as a failure under its own name, so it is not counted as a fault (#554)', async () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { port } = portAnswering(Response.json({ code: 'order.refused' }, { status: 403 }));
    // Act + Assert
    expect(await port.post(DRAFT)).toEqual({ kind: 'failed' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('storefront.checkout.order_gated'));
    warn.mockRestore();
  });
});
