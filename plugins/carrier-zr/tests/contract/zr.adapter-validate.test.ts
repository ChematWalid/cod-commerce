import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIND, row, world } from '../fixtures/adapter-world';
import { accountOf, bodiesOf, guid, listed, paceOf, problem, type Reply } from '../fixtures/fake-zr';
import { READY_ID, SEARCH_WORKFLOWS } from '../fixtures/places';

const refOf = (n: number) => ({ reference: String(n), trackingNumber: `zr-${String(n)}`, carrierParcelId: guid(n) });
const rowOf = (n: number, state = 'commande_recue') =>
  row({ id: guid(n), trackingNumber: `zr-${String(n)}`, externalId: String(n), state: { name: state } });
const moveOf = (n: number) => `PATCH /v1/parcels/${guid(n)}/state`;

/** Parcels 1 to `count` as we know them, and the rows the carrier lists for them. */
function asked(count: number, rows: readonly unknown[], options: Parameters<typeof world>[0] = {}) {
  const at = world(options);
  at.carrier.on(FIND, listed(rows));
  const refs = Array.from({ length: count }, (_, index) => refOf(index + 1));
  for (const { carrierParcelId } of refs) at.carrier.on(`PATCH /v1/parcels/${carrierParcelId}/state`, { json: {} });
  return { ...at, validate: () => at.adapter.validate(accountOf(), refs, at.carrier.call) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('validate', () => {
  it('reads all parcels in one search, and moves only the waiting ones', async () => {
    // Arrange
    const { carrier, validate } = asked(3, [rowOf(1), rowOf(2, 'pret_a_expedier'), rowOf(3, 'livre')]);

    // Act
    const validated = await validate();

    // Assert
    expect([...validated].sort()).toEqual(['zr-1', 'zr-2', 'zr-3']);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/search')).toHaveLength(1);
    expect(carrier.sent('GET')).toEqual([]);
    expect(carrier.sent('PATCH')).toHaveLength(1);
    expect(carrier.asked.at(-1)?.body).toEqual({ parcelId: guid(1), newStateId: READY_ID });
  });

  it('leaves out, unmoved, a parcel that is missing, unknown or another, and validates the others', async () => {
    // Arrange
    const other = { ...rowOf(3), id: guid(99) };
    const { carrier, signals, validate } = asked(4, [rowOf(2, 'un_etat_inconnu'), other, rowOf(4)]);

    // Act and assert
    expect(await validate()).toEqual(['zr-4']);
    expect(carrier.sent('PATCH')).toHaveLength(1);
    expect(signals.seen).toEqual(Array(3).fill('statuses answer_unreadable'));
  });

  it.each<[string, Reply, string[]]>([
    ['refuses to move', problem(404, 'ParcelStates.NotFound'), []],
    ['answers unreadably', { status: 403 }, ['statuses answer_unreadable']],
  ])('leaves out a parcel the carrier %s, and goes on with the next', async (_name, reply, seen) => {
    // Arrange
    const { carrier, signals, validate } = asked(2, [rowOf(1), rowOf(2)]);
    carrier.on(moveOf(1), reply);

    // Act and assert
    expect(await validate()).toEqual(['zr-2']);
    expect(signals.seen).toEqual(seen);
  });

  it('throws, moving nothing, when the workflow has no ready state', async () => {
    // Arrange
    const { carrier, validate } = asked(1, [rowOf(1)]);
    carrier.on(SEARCH_WORKFLOWS, listed([]));

    // Act and assert
    await expect(validate()).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(carrier.sent('PATCH')).toEqual([]);
  });

  it('stops before the call runs out of time, as a try that counts only when it got no further', async () => {
    // Arrange: each move takes 10 of the 18 seconds
    vi.useFakeTimers({ toFake: ['Date'] });
    const { carrier, validate } = asked(3, [rowOf(1), rowOf(2), rowOf(3)]);
    for (const n of [1, 2, 3]) {
      carrier.on(moveOf(n), () => {
        vi.setSystemTime(Date.now() + 10_000);
        return { json: {} };
      });
    }

    // Act and assert
    await expect(validate()).rejects.toMatchObject({ retryAfterSeconds: 12, notSent: true });
    expect(carrier.sent('PATCH')).toHaveLength(2);

    // Act and assert: the carrier said yes and still lists them as waiting
    await expect(validate()).rejects.toMatchObject({ retryAfterSeconds: 12, notSent: false });
  });

  it.each([
    [3, 1],
    [2, 0],
  ])('waits for its turn without using up a try: with %i turns it moves %i', async (allowed, moves) => {
    // Arrange: one turn is for the search, one for the workflow
    let turns = allowed;
    const pace = paceOf({ consumeRule: () => Promise.resolve({ allowed: (turns -= 1) >= 0, retryAfterSeconds: 60 }) });
    const { carrier, validate } = asked(2, [rowOf(1), rowOf(2)], { pace });

    // Act and assert
    await expect(validate()).rejects.toMatchObject({ retryAfterSeconds: 60, notSent: true });
    expect(carrier.sent('PATCH')).toHaveLength(moves);
  });

  it('uses up a try when its turns run out after a refused move only', async () => {
    // Arrange: one turn is for the search, one for the workflow, one for the refused move
    let turns = 3;
    const pace = paceOf({ consumeRule: () => Promise.resolve({ allowed: (turns -= 1) >= 0, retryAfterSeconds: 60 }) });
    const { carrier, validate } = asked(2, [rowOf(1), rowOf(2)], { pace });
    carrier.on(moveOf(1), problem(404, 'ParcelStates.NotFound'));

    // Act and assert
    await expect(validate()).rejects.toMatchObject({ retryAfterSeconds: 60, notSent: false });
  });

  it.each<[string, Reply, new (...args: never[]) => Error]>([
    ['401', { status: 401 }, CarrierAuthError],
    ['429', { status: 429 }, CarrierRateLimitedError],
    ['500', { status: 500 }, CarrierUnavailableError],
    ['silence', { error: new CarrierNoAnswerError() }, CarrierNoAnswerError],
  ])('throws on %s', async (_name, reply, expected) => {
    // Arrange
    const { carrier, validate } = asked(1, [rowOf(1)]);
    carrier.on(moveOf(1), reply);

    // Act and assert
    await expect(validate()).rejects.toBeInstanceOf(expected);
  });
});
