import { type MeterProvider, metrics } from '@opentelemetry/api';
import { TURNSTILE_ACTIONS } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTAKE_CHALLENGE_TIMEOUT_MS } from '../../domain/constants';
import { TurnstileIntakeVerifier } from '../../infrastructure/turnstile-intake-verifier';

const STORE_ID = '4200000000000000001';
const SETTINGS = { secretKey: 'synthetic-turnstile-secret', hostname: 'challenge.example.test' };
const PASSING = { success: true, hostname: SETTINGS.hostname, action: TURNSTILE_ACTIONS.codSubmit, cdata: STORE_ID };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function answering(answer: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(answer), { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** A fetch that never answers on its own: it settles only when its signal aborts. */
function hanging(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out', 'TimeoutError'));
          });
        }),
    ),
  );
}

describe('the intake Turnstile verifier (D3412, D3413)', () => {
  it('passes a token issued for the challenge page, the cod_submit action and the signed store', async () => {
    // Arrange
    const fetchMock = answering(PASSING);

    // Act
    const outcome = await new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID);

    // Assert
    expect(outcome).toBe('passed');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('verifier maps a foreign hostname to failed', async () => {
    // Arrange
    answering({ ...PASSING, hostname: 'evil.example' });
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const outcome = await new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID);

    // Assert
    expect(outcome).toBe('failed');
  });

  it('fails a token issued for another store', async () => {
    // Arrange
    answering({ ...PASSING, cdata: '4200000000000000002' });
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const outcome = await new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID);

    // Assert
    expect(outcome).toBe('failed');
  });

  it('asks the configured siteverify instead of the provider when one is set', async () => {
    // Arrange
    const fetchMock = answering(PASSING);
    const siteverifyUrl = 'http://127.0.0.1:9/siteverify';

    // Act
    await new TurnstileIntakeVerifier({ ...SETTINGS, siteverifyUrl }).verify('synthetic-token', STORE_ID);

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(siteverifyUrl, expect.anything());
  });

  it('verifier times out after 1500 ms as unavailable', async () => {
    // Arrange
    vi.useFakeTimers();
    hanging();
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    let outcome: string | undefined;
    const verifying = new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID).then((value) => {
      outcome = value;
    });

    // Act
    await vi.advanceTimersByTimeAsync(INTAKE_CHALLENGE_TIMEOUT_MS - 1);
    const beforeDeadline = outcome;
    await vi.advanceTimersByTimeAsync(1);
    await verifying;

    // Assert
    expect(INTAKE_CHALLENGE_TIMEOUT_MS).toBe(1500);
    expect(beforeDeadline).toBeUndefined();
    expect(outcome).toBe('unavailable');
  });

  it('reports a provider server error as unavailable', async () => {
    // Arrange
    answering({ success: false }, 503);
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

    // Act
    const outcome = await new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID);

    // Assert
    expect(outcome).toBe('unavailable');
  });
});

describe('TurnstileIntakeVerifier counter (#549)', () => {
  it('counts a check it could not complete as unavailable on the intake surface', async () => {
    // Arrange
    const added: unknown[] = [];
    metrics.setGlobalMeterProvider({
      getMeter: () => ({
        createCounter: (name: string) => ({ add: (_n: number, labels: unknown) => added.push({ name, labels }) }),
      }),
    } as unknown as MeterProvider);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

    // Act
    await new TurnstileIntakeVerifier(SETTINGS).verify('synthetic-token', STORE_ID);

    // Assert
    expect(added).toEqual([
      { name: 'turnstile_verifications_total', labels: { surface: 'intake', result: 'unavailable' } },
    ]);
    vi.unstubAllGlobals();
  });
});
