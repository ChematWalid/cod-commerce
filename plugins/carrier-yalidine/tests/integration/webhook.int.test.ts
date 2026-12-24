import { Logger } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { at, bodyOf, type CarrierEvent, event, SECRETS, signed, webhookWorld } from './webhook-world';

// No test may reach the real carrier, whatever else it forgets to fake.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => ({ request: () => Promise.reject(new Error('a test asked the network')) }),
}));

const { suite, kit, enable, shipped, urlOf, post, stored, settled, historyOf, announced } = webhookWorld(996);

describe('Yalidine webhooks (P5.S4)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(enable);

  it('applies one event of five deliveries, and never goes back for an older one', async () => {
    // Arrange
    const { order, parcelId, accountId, webhookKey } = await shipped('a', 'yal-replay');
    const send = (...events: CarrierEvent[]) =>
      post(webhookKey, bodyOf(...events), signed(SECRETS.a, bodyOf(...events)));
    const newer = event('evt-1', 'yal-replay', 'Sorti en livraison');

    // Act: the same delivery five times, then the same event in another envelope beside an older one
    const answers = [];
    for (let time = 0; time < 5; time += 1) answers.push(await send(newer));
    answers.push(await send(event('evt-0', 'yal-replay', 'Transfert', at(-240)), newer));
    const ends = await settled(accountId);

    // Assert
    expect(answers).toEqual(Array(6).fill(200));
    expect(ends).toEqual(['processed', 'processed']);
    expect(await historyOf(parcelId)).toEqual([['out-for-delivery', 'Sorti en livraison']]);
    expect(await announced(order)).toBe(1);
    expect(await kit.orderRowOf(order)).toMatchObject({ trackingStatus: 'out-for-delivery' });
  });

  it('delivers the order, and keeps an unknown status as the carrier wrote it', async () => {
    // Arrange
    const { order, parcelId, accountId, webhookKey } = await shipped('a', 'yal-delivered');
    const body = bodyOf(
      event('evt-1', 'yal-delivered', 'Colis scanné'),
      event('evt-2', 'yal-delivered', 'Livré'),
      event('evt-3', 'yal-made-by-hand', 'Livré'),
    );

    // Act
    const answer = await post(webhookKey, body, signed(SECRETS.a, body));

    // Assert
    expect([answer, await settled(accountId)]).toEqual([200, ['processed']]);
    expect(await historyOf(parcelId)).toEqual([
      [null, 'Colis scanné'],
      ['delivered', 'Livré'],
    ]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });

  it('refuses a bad, foreign or missing signature and an account without a secret, logging no secret', async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('a', 'yal-refused');
    const unset = await shipped('a', 'yal-unset', '');
    const body = bodyOf(event('evt-1', 'yal-refused', 'Livré'));
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));

    // Act
    const answers = [
      await post(webhookKey, body, signed(SECRETS.b, body)),
      await post(webhookKey, `${body} `, signed(SECRETS.a, body)),
      await post(webhookKey, body, undefined),
      await post(unset.webhookKey, body, signed('', body)),
      await post('0'.repeat(32), body, signed(SECRETS.a, body)),
    ];

    // Assert
    expect(answers).toEqual([401, 401, 401, 401, 404]);
    expect([await stored(accountId), await stored(unset.accountId), await historyOf(parcelId)]).toEqual([[], [], []]);
    const lines = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(lines).toContain(`account=${accountId} outcome=bad-signature`);
    expect(lines).toContain(`account=${unset.accountId} outcome=no-secret`);
    expect(lines).not.toMatch(/synthetic-webhook-secret|yal-refused/);
  });

  it("moves only its own business's parcel when both have the same tracking number", async () => {
    // Arrange
    const ofA = await shipped('a', 'yal-same');
    const ofB = await shipped('b', 'yal-same');
    const body = bodyOf(event('evt-1', 'yal-same', 'Livré'));

    // Act: A's webhook, and A's signature on B's address
    const own = await post(ofA.webhookKey, body, signed(SECRETS.a, body));
    const crossed = await post(ofB.webhookKey, body, signed(SECRETS.a, body));
    await settled(ofA.accountId);

    // Assert
    expect([own, crossed]).toEqual([200, 401]);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ trackingStatus: 'delivered' });
    expect(await kit.rowOf(ofB.parcelId)).toMatchObject({ trackingStatus: 'to-desk' });
    expect(await stored(ofB.accountId)).toEqual([]);
  });

  it("answers the carrier's subscription check on each business's address only", async () => {
    // Arrange
    const keys = [(await shipped('a', 'yal-sub-a')).webhookKey, (await shipped('b', 'yal-sub-b')).webhookKey];
    const check = async (key: string | undefined, query: string) => {
      const answer = await fetch(`${urlOf(String(key))}?${query}`);
      return [answer.status, await answer.text()];
    };

    // Act
    const known = [
      await check(keys[0], 'subscribe=1&crc_token=tok-a'),
      await check(keys[1], 'subscribe=1&crc_token=tok-b'),
    ];
    const refused = [
      await check('0'.repeat(32), 'subscribe=1&crc_token=tok'),
      await check(keys[0], 'crc_token=tok'),
      await check(keys[0], 'subscribe=1&crc_token=%3Cb%3E'),
    ];

    // Assert
    expect(known).toEqual([
      [200, 'tok-a'],
      [200, 'tok-b'],
    ]);
    expect(refused).toEqual(Array(3).fill([404, '']));
  });

  it("still applies a suspended business's webhooks", async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('b', 'yal-suspended');
    const { businessId } = suite.fixtures.b;
    const suspend = (status: string) =>
      kit.api().sql('UPDATE business SET status = $2 WHERE id = $1', [businessId, status]);
    const body = bodyOf(event('evt-1', 'yal-suspended', 'Transfert'));

    // Act
    await suspend('suspended');
    const answer = await post(webhookKey, body, signed(SECRETS.b, body));
    const ends = await settled(accountId);
    await suspend('active');

    // Assert
    expect([answer, ends]).toEqual([200, ['processed']]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'in-transit' });
  });
});
