import { describe, expect, it, vi } from 'vitest';
import { TURNSTILE_MESSAGE_TYPES } from '../../src/challenge/messages';
import { TURNSTILE_WAIT_MS } from '../../src/checkout/constants';
import { TurnstileTokens } from '../../src/checkout/turnstile-token';

const CHALLENGE_ORIGIN = 'https://challenge.example.dz';

const tokenMessage = (token: string, origin = CHALLENGE_ORIGIN) => ({
  origin,
  data: { type: TURNSTILE_MESSAGE_TYPES.token, token },
});

function tokens() {
  const reset = vi.fn<() => void>();
  return { source: new TurnstileTokens(CHALLENGE_ORIGIN, { reset }), reset };
}

describe('turnstile tokens of the checkout frame', () => {
  it('hands the token the challenge page posted, then resets the widget', async () => {
    // Arrange
    const { source, reset } = tokens();
    source.receive(tokenMessage('token-A'));
    // Act
    const taken = await source.take();
    // Assert
    expect(taken).toBe('token-A');
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('hands the new token of the reset widget on the next take', async () => {
    // Arrange: the first submit spends token A and gets a 409; the reset widget then posts token B.
    const { source, reset } = tokens();
    source.receive(tokenMessage('token-A'));
    const first = await source.take();
    // Act
    const second = source.take();
    source.receive(tokenMessage('token-B'));
    // Assert
    expect(await second).toBe('token-B');
    expect(first).not.toBe(await second);
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('never hands the same token twice', async () => {
    vi.useFakeTimers();
    const { source } = tokens();
    source.receive(tokenMessage('token-A'));
    await source.take();
    const again = source.take();
    await vi.advanceTimersByTimeAsync(TURNSTILE_WAIT_MS);
    expect(await again).toBeUndefined();
    vi.useRealTimers();
  });

  it('submits without a token when none arrives in time (the webview skip)', async () => {
    vi.useFakeTimers();
    const { source } = tokens();
    const taken = source.take();
    await vi.advanceTimersByTimeAsync(TURNSTILE_WAIT_MS);
    expect(await taken).toBeUndefined();
    vi.useRealTimers();
  });

  it.each([
    ['another origin', tokenMessage('token-X', 'https://evil.example')],
    ['another message type', { origin: CHALLENGE_ORIGIN, data: { type: 'other', token: 'token-X' } }],
    ['a token outside the Turnstile alphabet', tokenMessage('token <script>')],
    ['a non-object message', { origin: CHALLENGE_ORIGIN, data: 'token-X' }],
  ])('ignores %s', async (_name, message) => {
    vi.useFakeTimers();
    const { source } = tokens();
    source.receive(message);
    const taken = source.take();
    await vi.advanceTimersByTimeAsync(TURNSTILE_WAIT_MS);
    expect(await taken).toBeUndefined();
    vi.useRealTimers();
  });

  it('forgets an expired token', async () => {
    vi.useFakeTimers();
    const { source } = tokens();
    source.receive(tokenMessage('token-A'));
    source.receive(tokenMessage(''));
    const taken = source.take();
    await vi.advanceTimersByTimeAsync(TURNSTILE_WAIT_MS);
    expect(await taken).toBeUndefined();
    vi.useRealTimers();
  });
});
