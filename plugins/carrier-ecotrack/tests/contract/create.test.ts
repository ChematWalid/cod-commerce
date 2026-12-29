import { type CarrierCall, CarrierNoAnswerError } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VALIDATE_WAIT_MS } from '../../domain/constants';
import {
  accepted,
  accountOf,
  made,
  paceOf,
  parcelOf,
  rejected,
  type Reply,
  resultOf,
  ROUTES,
  world,
} from '../fixtures/ecotrack-world';

const AUTO = accountOf({ autoValidate: true });

describe('a create the carrier takes', () => {
  it("sends the parcel once, with the commune in the carrier's own spelling, and answers its number", async () => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, resultOf(made));

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual([accepted(true)]);
    expect(site.sent('POST')).toEqual(['/api/v1/create/orders']);
    expect(site.asked.at(-1)?.body).toMatchObject({
      orders: { '0': { reference: '9001', commune: 'BAB-EZZOUAR', code_wilaya: 16, code_postal: '16024', type: 1 } },
    });
  });

  it('sends a commune law 26-06 moved under the wilaya the carrier still lists it in', async () => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, resultOf(made));
    const recipient = { ...parcelOf().recipient, wilayaCode: '68', communeOns: 2820 };

    // Act
    const outcomes = await create(parcelOf({ recipient }));

    // Assert
    expect(outcomes).toEqual([accepted(true)]);
    expect(site.asked.at(-1)?.body).toMatchObject({ orders: { '0': { commune: 'Bou Saada', code_wilaya: 28 } } });
  });

  it('sends an exchange as type 2 with the goods to take back', async () => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, resultOf(made));
    const exchangeOf = { reference: '8000', trackingNumber: 'ECO0', carrierParcelId: null };

    // Act
    const outcomes = await create(
      parcelOf({ exchangeOf, exchangeGoods: [{ label: 'Montre', quantity: 1 }], collect: 0 }),
    );

    // Assert
    expect(outcomes).toEqual([accepted(true)]);
    expect(site.asked.at(-1)?.body).toMatchObject({
      orders: { '0': { type: 2, produit_a_recuperer: 'Montre x1', montant: 0 } },
    });
  });

  it('reads each parcel of a 422 by itself', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.create, { status: 422, json: { results: { '9001': made, '9002': { telephone: ['synthetic'] } } } });

    // Act
    const outcomes = await adapter.createParcels(accountOf(), [parcelOf(), parcelOf({ reference: '9002' })], site.call);

    // Assert
    expect(outcomes).toEqual([
      accepted(true),
      { kind: 'rejected', reference: '9002', reason: 'wrongPhone', detail: 'carrier-refused' },
    ]);
    expect(site.sent('POST')).toHaveLength(1);
  });

  it('sends nothing once the gate is closed', async () => {
    // Arrange
    const { site, create } = world({ isOpen: false });

    // Act and assert
    expect(await create()).toEqual([rejected('carrier-not-open')]);
    expect(site.asked).toEqual([]);
  });
});

describe('the validation right after a create', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['on', AUTO, false, ['/api/v1/valid/order?tracking=ECO1']],
    ['off', accountOf(), true, []],
  ])('with the switch %s', async (_name, account, isAwaiting, validations) => {
    // Arrange
    const { site, create, sentTo } = world();
    site.on(ROUTES.create, resultOf(made)).on(ROUTES.validate, { json: { success: true } });

    // Act and assert
    expect(await create(parcelOf(), account)).toEqual([accepted(isAwaiting)]);
    expect(sentTo(ROUTES.validate)).toEqual(validations);
  });

  it.each<[string, Reply]>([
    ['is refused', { json: { success: false, error: 10_009 } }],
    ['gets a 401', { status: 401 }],
    ['gets a 429', { status: 429 }],
    ['gets a 500', { status: 500 }],
    ['gets an HTML page', { text: '<html></html>' }],
    ['gets no answer', { error: new CarrierNoAnswerError() }],
    ['breaks on our side', { error: new TypeError('synthetic') }],
  ])('never loses the parcel when it %s', async (_name, reply) => {
    // Arrange
    const { site, create, sentTo } = world();
    site.on(ROUTES.create, resultOf(made)).on(ROUTES.validate, reply);

    // Act and assert
    expect(await create(parcelOf(), AUTO)).toEqual([accepted(true)]);
    expect(sentTo(ROUTES.validate)).toHaveLength(1);
  });

  it('is tried again when the pace of many dispatches put it off', async () => {
    // Arrange: the validation is the first request that gets no turn
    vi.useFakeTimers();
    let turns = 0;
    const consumeRule = () => {
      turns += 1;
      return Promise.resolve({ allowed: turns !== 4, retryAfterSeconds: 6 });
    };
    const { site, create, sentTo } = world({ pace: paceOf({ consumeRule }) });
    site.on(ROUTES.create, resultOf(made)).on(ROUTES.validate, { json: { success: true } });

    // Act
    const answer = create(parcelOf(), AUTO);
    await vi.advanceTimersByTimeAsync(6_000);

    // Assert
    expect(await answer).toEqual([accepted(false)]);
    expect(sentTo(ROUTES.validate)).toHaveLength(1);
  });

  it('is waited for 10 seconds at most', async () => {
    // Arrange
    vi.useFakeTimers();
    const { site, adapter } = world();
    site.on(ROUTES.create, resultOf(made));
    const silent: CarrierCall = {
      signal: site.call.signal,
      http: {
        request: (url, request) =>
          url.includes('valid/order') ? new Promise(() => undefined) : site.call.http.request(url, request),
      },
    };
    const onAnswer = vi.fn();

    // Act
    const answer = adapter.createParcels(AUTO, [parcelOf()], silent).then(onAnswer);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(VALIDATE_WAIT_MS - 1);
    const callsBefore = onAnswer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    await answer;

    // Assert
    expect(callsBefore).toBe(0);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith([accepted(true)]);
  });
});
