import { STOREFRONT_RELAY_PATHS, type AbandonedCheckoutBodyInput } from '@cod/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AbandonedFormValues,
  abandonedSendOf,
  createAbandonedSender,
  relayAbandonedPost,
} from '../../src/checkout/abandoned-checkout';
import { ABANDONED_DEBOUNCE_MS } from '../../src/checkout/constants';

const DEVICE_ID = '3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c';
const LINES = [{ variantId: '12', quantity: 2 }];

const VALID: AbandonedFormValues = {
  name: ' Amina ',
  phone: '0555 12 34 56',
  address: '',
  provinceCode: '16',
  commune: { townOns: '1601', isStopdesk: true, isHomeDelivery: true },
  deliveryType: 'home',
};

describe('the abandoned checkout send (D3422)', () => {
  it('builds a send only once name, phone, wilaya and commune are valid', () => {
    // Arrange
    const incomplete: AbandonedFormValues[] = [
      { ...VALID, name: '  ' },
      { ...VALID, phone: '12' },
      { ...VALID, provinceCode: null },
      { ...VALID, commune: null },
    ];

    // Act
    const send = abandonedSendOf(VALID, LINES, DEVICE_ID);

    // Assert
    expect(send?.body).toEqual({
      deviceId: DEVICE_ID,
      stopdesk: false,
      orderClient: { name: 'Amina', phone: '0555 12 34 56', provinceCode: '16', townOns: '1601' },
      orderItems: LINES,
    });
    expect(incomplete.map((values) => abandonedSendOf(values, LINES, DEVICE_ID))).toEqual([null, null, null, null]);
    expect(abandonedSendOf(VALID, [], DEVICE_ID)).toBeNull();
  });

  it('keeps what is in a pack', () => {
    const lines = [{ variantId: '12', quantity: 1, contents: [{ variantId: '71', quantity: 2 }] }];

    expect(abandonedSendOf(VALID, lines, DEVICE_ID)?.body.orderItems).toEqual(lines);
  });

  it('keys a send by the four fields only, so an address edit is not a new send', () => {
    // Act
    const first = abandonedSendOf(VALID, LINES, DEVICE_ID);
    const withAddress = abandonedSendOf({ ...VALID, address: 'Rue 1' }, LINES, DEVICE_ID);
    const renamed = abandonedSendOf({ ...VALID, name: 'Amina B.' }, LINES, DEVICE_ID);

    // Assert
    expect(withAddress?.key).toBe(first?.key);
    expect(renamed?.key).not.toBe(first?.key);
  });
});

describe('the debounced abandoned sender', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const senderWith = () => {
    const post = vi.fn<(body: AbandonedCheckoutBodyInput) => Promise<void>>(() => Promise.resolve());
    const sender = createAbandonedSender({
      post,
      delayMs: ABANDONED_DEBOUNCE_MS,
      setTimer: (run, ms) => setTimeout(run, ms),
      clearTimer: (timer) => {
        clearTimeout(timer);
      },
    });
    return { post, sender };
  };

  it('sends once after the pause, never per change, and not again for the same four fields', () => {
    // Arrange
    const { post, sender } = senderWith();
    const send = abandonedSendOf(VALID, LINES, DEVICE_ID);

    // Act
    sender.update(send);
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS - 1);
    sender.update(send);
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);
    sender.update(abandonedSendOf({ ...VALID, address: 'Rue 1' }, LINES, DEVICE_ID));
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);

    // Assert
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(send?.body);
  });

  it("sends again once a pack's contents become known, and when they change, but not for a new quantity", () => {
    const { post, sender } = senderWith();
    const pack = (quantity: number, variantId?: string) => [
      { variantId: '12', quantity, ...(variantId !== undefined && { contents: [{ variantId, quantity: 2 }] }) },
    ];

    for (const lines of [pack(1), pack(1, '71'), pack(3, '71'), pack(3, '72')]) {
      sender.update(abandonedSendOf(VALID, lines, DEVICE_ID));
      vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);
    }

    expect(post.mock.calls.map(([{ orderItems }]) => orderItems)).toEqual([pack(1), pack(1, '71'), pack(3, '72')]);
  });

  it('sends again when the four fields change after a send, and drops a pending send when paused', () => {
    // Arrange
    const { post, sender } = senderWith();

    // Act
    sender.update(abandonedSendOf(VALID, LINES, DEVICE_ID));
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);
    sender.update(abandonedSendOf({ ...VALID, name: 'Amina B.' }, LINES, DEVICE_ID));
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);
    sender.update(abandonedSendOf({ ...VALID, name: 'Amina Benali' }, LINES, DEVICE_ID));
    sender.update(null);
    vi.advanceTimersByTime(ABANDONED_DEBOUNCE_MS);

    // Assert
    expect(post.mock.calls.map(([body]) => body.orderClient.name)).toEqual(['Amina', 'Amina B.']);
  });
});

describe('the abandoned relay post', () => {
  it('posts same-origin JSON and logs, never throws, on a refusal or a network error', async () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new TypeError('offline'));
    const post = relayAbandonedPost(fetchImpl);
    const body = abandonedSendOf(VALID, LINES, DEVICE_ID)?.body as AbandonedCheckoutBodyInput;

    // Act
    await post(body);
    await post(body);
    await post(body);

    // Assert
    expect(fetchImpl).toHaveBeenCalledWith(STOREFRONT_RELAY_PATHS.abandoned, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
