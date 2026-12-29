import { type LineProblem, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AbandonedCheckoutService, type AbandonedCheckoutPorts } from '../../application/abandoned-checkout.service';
import { AbandonedBodyInvalidError } from '../../domain/abandoned-checkout';
import { ABANDONED_PURGE_BATCH_SIZE, ABANDONED_PURGE_TIMEOUT_MS } from '../../domain/constants';
import { abandonedPurgeTask } from '../../infrastructure/abandoned-purge.task';
import { aQuote } from '../support/intake-fixtures';
import { A_CONTEXT } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const NOW = new Date('2026-11-29T03:45:00Z');
/** A variant id the signed store's channel does not sell: another store's. */
const FOREIGN = '77';

const A_FORM = {
  deviceId: '3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c',
  stopdesk: false,
  orderClient: { name: 'Amina', phone: '0555123456', provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: '12', quantity: 1 }],
};

class StoreOverCap extends Error {}

/** A deadline no test run reaches, and a clock that stands still before it. */
const SOLD_OUT = '14';
const FAR_DEADLINE = new Date('2026-11-29T04:00:00Z');
const stillClock = (): Date => NOW;

/**
 * Ports that record what they were asked, with `backlog` expired rows in one business. Each batch deletes `lost` rows
 * fewer than it selected, as when a send refreshes a row between the select and the delete.
 */
function portsWith(steps: string[], backlog = 0, storeOverCap = false, lost = 0): AbandonedCheckoutPorts {
  let left = backlog;
  return {
    writer: {
      upsert: (_ctx, _scope, capture) => {
        steps.push(`upsert:${capture.items.map((item) => item.variantId).join(',')}`);
        return Promise.resolve();
      },
    },
    pricing: {
      quote: (_ctx, _scope, request) => {
        steps.push('quote');
        const lineProblems = request.lines.flatMap(({ variantId }): LineProblem[] => {
          if (variantId === FOREIGN) return [{ variantId, reason: 'not-available' }];
          return variantId === SOLD_OUT ? [{ variantId, reason: 'sold-out' }] : [];
        });
        const lines = request.lines
          .filter(({ variantId }) => variantId !== FOREIGN)
          .flatMap(({ variantId }) => aQuote().lines.map((line) => ({ ...line, variantId })));
        return Promise.resolve(aQuote({ lines, lineProblems, available: lineProblems.length === 0 }));
      },
    },
    storeBucket: {
      consume: () => {
        steps.push('consumeStore');
        return storeOverCap ? Promise.reject(new StoreOverCap()) : Promise.resolve();
      },
    },
    rows: { list: () => Promise.resolve([]) },
    purge: {
      deleteUpdatedBefore: (_ctx, _businessId, _cutoff, limit) => {
        const selected = Math.min(left, limit);
        left -= selected;
        steps.push(`delete:${String(selected)}`);
        return Promise.resolve({ selected, deleted: Math.max(selected - lost, 0) });
      },
    },
    businesses: { businessIdsAfter: (_ctx, after) => Promise.resolve(after === undefined ? [SCOPE.businessId] : []) },
    cursor: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
    stores: { storeChannelsOf: () => Promise.resolve([]) },
    logger: { warn: (message) => steps.push(`warn:${message}`) },
    flow: { abandonedSent: () => undefined },
  };
}

describe('the abandoned checkout service (D3422, D3471)', () => {
  it("spends the store's bucket for every valid send before writing, and writes nothing over the cap", async () => {
    // Arrange
    const steps: string[] = [];
    const overCap: string[] = [];

    // Act
    await new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, A_FORM, NOW);
    const refused = new AbandonedCheckoutService(portsWith(overCap, 0, true)).upsert(A_CONTEXT, SCOPE, A_FORM, NOW);

    // Assert
    expect(steps).toEqual(['consumeStore', 'quote', 'upsert:12']);
    await expect(refused).rejects.toBeInstanceOf(StoreOverCap);
    expect(overCap).toEqual(['consumeStore']);
  });

  it('stores only the variants the signed store sells, after the store bucket counted the send (#340)', async () => {
    // Arrange
    const steps: string[] = [];
    const form = {
      ...A_FORM,
      orderItems: [
        { variantId: '12', quantity: 1 },
        { variantId: FOREIGN, quantity: 3 },
      ],
    };

    // Act
    await new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, form, NOW);

    // Assert
    expect(steps).toEqual(['consumeStore', 'quote', 'upsert:12']);
  });

  it('keeps a line that is only sold out, so the merchant still sees who wanted it', async () => {
    const steps: string[] = [];
    const orderItems = [SOLD_OUT, FOREIGN].map((variantId) => ({ variantId, quantity: 1 }));

    await new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, { ...A_FORM, orderItems }, NOW);

    expect(steps).toEqual(['consumeStore', 'quote', `upsert:${SOLD_OUT}`]);
  });

  it('keeps the sold-out colour a buyer chose, and drops contents that do not fit the pack', async () => {
    const [soldOutColour, misfit] = ['31', '33'].map((variantId) => ({
      variantId: '90',
      quantity: 1,
      contents: [{ variantId, quantity: 1 }],
    }));
    const stored: unknown[] = [];
    const ports: AbandonedCheckoutPorts = {
      ...portsWith([]),
      writer: { upsert: (_ctx, _scope, { items }) => Promise.resolve(void stored.push(...items)) },
      pricing: {
        quote: (_ctx, _scope, _request, mode) => {
          const refusedLines = mode === 'capture' ? [1] : [0, 1];
          const lineProblems = refusedLines.map((line) => ({ variantId: '90', reason: 'pack-changed' as const, line }));
          const lines = aQuote().lines.map((line) => ({ ...line, variantId: '90' }));
          return Promise.resolve(aQuote({ lines, lineProblems, available: false }));
        },
      },
    };
    const form = { ...A_FORM, orderItems: [soldOutColour, misfit] };

    await new AbandonedCheckoutService(ports).upsert(A_CONTEXT, SCOPE, form, NOW);

    expect(stored).toEqual([soldOutColour, { variantId: '90', quantity: 1 }]);
  });

  it('writes nothing when no variant of the cart is sold by the signed store (#340)', async () => {
    // Arrange
    const steps: string[] = [];
    const form = { ...A_FORM, orderItems: [{ variantId: FOREIGN, quantity: 1 }] };

    // Act
    await new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, form, NOW);

    // Assert
    expect(steps).toEqual(['consumeStore', 'quote']);
  });

  it('drops and logs a send whose variant check fails, rather than storing it unchecked (#340)', async () => {
    // Arrange
    const steps: string[] = [];
    const ports = { ...portsWith(steps), pricing: { quote: () => Promise.reject(new Error('engine broke')) } };

    // Act
    await new AbandonedCheckoutService(ports).upsert(A_CONTEXT, SCOPE, A_FORM, NOW);

    // Assert
    expect(steps).toEqual(['consumeStore', expect.stringMatching(/^warn:.*4200000000000000001.*Error/)]);
    expect(steps.join(' ')).not.toContain(A_FORM.orderClient.phone);
  });

  it('counts each send that passed the store bucket once by how it ended, a thrown fault included', async () => {
    // Arrange
    const counted: string[] = [];
    const flow = { abandonedSent: (outcome: string) => void counted.push(outcome) };
    const base = { ...portsWith([]), flow };
    const send = (ports: AbandonedCheckoutPorts, body: unknown = A_FORM): Promise<void> =>
      new AbandonedCheckoutService(ports).upsert(A_CONTEXT, SCOPE, body, NOW);
    const foreign = { ...A_FORM, orderItems: [{ variantId: FOREIGN, quantity: 1 }] };

    // Act
    await send(base);
    await send(base, foreign);
    await send({ ...base, pricing: { quote: () => Promise.reject(new Error('engine broke')) } });
    const failed = send({ ...base, writer: { upsert: () => Promise.reject(new Error('write broke')) } });
    await expect(failed).rejects.toThrow('write broke');
    await expect(send({ ...portsWith([], 0, true), flow })).rejects.toBeInstanceOf(StoreOverCap);

    // Assert
    expect(counted).toEqual(['stored', 'unsellable', 'check_failed', 'error']);
  });

  it('refuses an invalid body before it spends a store token', async () => {
    // Arrange
    const steps: string[] = [];

    // Act
    const refused = new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, {}, NOW);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(AbandonedBodyInvalidError);
    expect(steps).toEqual([]);
  });

  it('purges a backlog in batches until a batch comes back short', async () => {
    // Arrange
    const steps: string[] = [];
    const backlog = ABANDONED_PURGE_BATCH_SIZE * 2 + 3;

    // Act
    const service = new AbandonedCheckoutService(portsWith(steps, backlog));
    const { deleted } = await service.purge(A_CONTEXT, { now: NOW, deadline: FAR_DEADLINE, clock: stillClock });

    // Assert
    expect(deleted).toBe(backlog);
    const size = String(ABANDONED_PURGE_BATCH_SIZE);
    expect(steps).toEqual([`delete:${size}`, `delete:${size}`, 'delete:3']);
  });

  it('goes on while a batch selected a full page, even when fewer rows were deleted', async () => {
    // Arrange
    const steps: string[] = [];
    const backlog = ABANDONED_PURGE_BATCH_SIZE + 3;
    const service = new AbandonedCheckoutService(portsWith(steps, backlog, false, 1));

    // Act
    await service.purge(A_CONTEXT, { now: NOW, deadline: FAR_DEADLINE, clock: stillClock });

    // Assert
    expect(steps).toEqual([`delete:${String(ABANDONED_PURGE_BATCH_SIZE)}`, 'delete:3']);
  });

  it('stops between batches at its deadline and reports it did not finish', async () => {
    // Arrange
    const steps: string[] = [];
    const deadline = new Date(NOW.getTime() + 2_000);
    let tick = 0;
    const clock = (): Date => new Date(NOW.getTime() + 1_000 * tick++);
    const service = new AbandonedCheckoutService(portsWith(steps, ABANDONED_PURGE_BATCH_SIZE * 10));

    // Act
    const outcome = await service.purge(A_CONTEXT, { now: NOW, deadline, clock });

    // Assert
    expect(steps).toHaveLength(2);
    expect(outcome).toEqual({ deleted: ABANDONED_PURGE_BATCH_SIZE * 2, unfinished: 1 });
  });

  it('runs the purge task under its timeout, so a long backlog never holds the scheduler', () => {
    // Act
    const { timeout } = abandonedPurgeTask.options;

    // Assert
    expect(timeout).toBe(ABANDONED_PURGE_TIMEOUT_MS);
  });
});
