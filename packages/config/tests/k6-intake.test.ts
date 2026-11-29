import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The pure intake helpers of the k6 flash sale (`ops/k6/lib/intake.js`), loaded by path like the other k6 libs. */
const K6_LIB = resolve(__dirname, '../../../ops/k6/lib');

interface QuoteBody {
  readonly lines: readonly { readonly variantId: string; readonly quantity: number }[];
  readonly destination: { readonly provinceCode: string; readonly townOns: string; readonly stopdesk: boolean };
  readonly phone: string;
  readonly codes: readonly string[];
}
interface IntakeLib {
  readonly uuidV4: (random?: () => number) => string;
  readonly syntheticPhone: (iteration: number) => string;
  readonly cartQuoteBody: (
    variantId: string,
    place: { provinceCode: string; townOns: string },
    phone: string,
  ) => QuoteBody;
  readonly intakeBody: (quoteToken: string, quoteBody: QuoteBody, iteration: number) => Record<string, unknown>;
  readonly intakeOutcomeOf: (status: number, body: unknown) => string;
}
const load = async <T>(file: string): Promise<T> => (await import(join(K6_LIB, file))) as T;

describe('ops/k6 flash-sale intake bodies', () => {
  it('makes a fresh uuid v4 device id per call', async () => {
    const { uuidV4 } = await load<IntakeLib>('intake.js');

    const first = uuidV4();
    const second = uuidV4();

    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second).not.toBe(first);
  });

  it('posts the draft of the quote it was given: same cart, place and phone', async () => {
    const { cartQuoteBody, intakeBody, syntheticPhone } = await load<IntakeLib>('intake.js');
    const quoteBody = cartQuoteBody('6001', { provinceCode: '16', townOns: '1601' }, syntheticPhone(7));

    const draft = intakeBody('token-1', quoteBody, 7);

    expect(quoteBody).toEqual({
      lines: [{ variantId: '6001', quantity: 1 }],
      destination: { provinceCode: '16', townOns: '1601', stopdesk: false },
      phone: '0500000007',
      codes: [],
    });
    expect(draft).toMatchObject({
      quoteToken: 'token-1',
      stopdesk: false,
      codes: [],
      orderItems: [{ variantId: '6001', quantity: 1 }],
      orderClient: { phone: '0500000007', provinceCode: '16', townOns: '1601' },
    });
    expect(draft).not.toHaveProperty('turnstileToken');
  });

  it.each([
    [201, { track: '#00000001' }, 'placed'],
    [201, { track: null }, 'held'],
    [202, null, 'spooled'],
    [201, {}, 'unexpected'],
    [404, null, 'unexpected'],
    [405, null, 'unexpected'],
    [409, null, 'unexpected'],
    [429, null, 'unexpected'],
  ])('counts a %i %j as %s', async (status, body, outcome) => {
    const { intakeOutcomeOf } = await load<IntakeLib>('intake.js');

    expect(intakeOutcomeOf(status, body)).toBe(outcome);
  });
});
