import { CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LABEL_SITE_WAIT_MS } from '../../domain/constants';
import { AT, PARCEL, row, world } from '../fixtures/adapter-world';
import { accountOf, listed, type Reply, TOKEN } from '../fixtures/fake-yalidine';

const LABEL = 'https://yalidine.app/app/label.php?tracking=yal-1&token=synthetic';
const SITE = 'GET /app/label.php';
const PDF: Reply = { text: '%PDF-1.4 synthetic' };

const labelled = (label: unknown, file: Reply = PDF) => {
  const at = world();
  at.carrier.on(`GET ${AT}`, listed([row({ label })])).on(SITE, file);
  return { ...at, get: () => at.adapter.getLabels(accountOf(), [PARCEL], at.carrier.call) };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('getLabels', () => {
  it("fetches the PDF from the carrier's site without the account's credentials", async () => {
    // Arrange
    const { carrier, get } = labelled(LABEL);

    // Act
    const pdf = await get();

    // Assert
    expect(Buffer.from(pdf ?? []).toString()).toBe('%PDF-1.4 synthetic');
    const [asked, file] = carrier.asked;
    expect(asked?.headers['X-API-TOKEN']).toBe(TOKEN);
    expect(file?.url.href).toBe(LABEL);
    expect(file?.headers).toEqual({ accept: 'application/pdf' });
  });

  it.each([
    'https://evil.example/label.pdf',
    'https://yalidine.app.evil.example/label.pdf',
    'https://yalidine.app@evil.example/label.pdf',
    'https://user:pass@yalidine.app/app/label.php',
    'https://yalidine.app:8443/app/label.php',
    'http://yalidine.app/app/label.php',
    'label.php',
    undefined,
  ])('asks nothing at the address %s, and reports it', async (label) => {
    // Arrange
    const { carrier, signals, get } = labelled(label);

    // Act and assert
    expect(await get()).toBeNull();
    expect(carrier.asked).toHaveLength(1);
    expect(signals.seen).toEqual(['labels answer_unreadable']);
  });

  it.each<[string, Reply]>([
    ['a page', { text: '<html></html>' }],
    ['a redirect', { status: 302, headers: { location: 'https://evil.example/' } }],
    ['a refusal', { status: 403, text: '%PDF-' }],
    ['that it is down', { status: 503 }],
    ['nothing it can be reached at', { error: new CarrierUnavailableError() }],
    ['nothing at all', { error: new CarrierNoAnswerError() }],
  ])('has no label when the site answers %s, and reports it', async (_name, file) => {
    // Arrange
    const { carrier, signals, get } = labelled(LABEL, file);

    // Act and assert
    expect(await get()).toBeNull();
    expect(carrier.asked).toHaveLength(2);
    expect(signals.seen).toEqual(['labels answer_unreadable']);
  });

  it('gives up on a silent site before the call to the carrier runs out of time', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { adapter, carrier, signals } = labelled(LABEL);
    const { request } = carrier.call.http;
    const http = {
      request: (...asked: Parameters<typeof request>) =>
        asked[0] === LABEL ? new Promise<never>(() => undefined) : request(...asked),
    };

    // Act
    const label = adapter.getLabels(accountOf(), [PARCEL], { ...carrier.call, http });
    await vi.advanceTimersByTimeAsync(LABEL_SITE_WAIT_MS);

    // Assert
    expect(await label).toBeNull();
    expect(signals.seen).toEqual(['labels answer_unreadable']);
  });

  it('throws a pause the site asks for, which a later try can mend', async () => {
    await expect(labelled(LABEL, { status: 429 }).get()).rejects.toBeInstanceOf(CarrierRateLimitedError);
  });
});
