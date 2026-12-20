import { MAX_LINE_OFFERS_APPLIED, MAX_ORDER_DISCOUNTS_APPLIED, MAX_QUOTE_CODES, MAX_QUOTE_LINES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OfferUsageService } from '../../application/offer-usage.service';
import { orderUsageOf } from '../../domain/engine/order-usage';
import { InvalidQuoteRequestError, NoActiveStoreError } from '../../domain/errors';
import type { OrderUsage } from '../../domain/engine/order-usage';
import { FakeActiveStores } from '../fakes/fake-active-stores';
import { InMemoryOfferTables } from '../fakes/in-memory-offer-repository';
import { aCode, anActiveOffer, newId, scopeA, scopeB } from '../support/offer-records';

const stores = new FakeActiveStores();
const ctx = stores.contextOf(scopeA);

/** A store with a code offer (total limit `limit`) and its code INFLU10 (limit `limit`), and the service over it. */
function setUpUsage(limit: number | null = 1) {
  const tables = new InMemoryOfferTables();
  const offer = anActiveOffer({ method: 'codes', totalUsageLimit: limit });
  tables.offerRows.push({ ...scopeA, value: offer });
  tables.codeRows.push({ ...scopeA, value: aCode(offer.id, 'INFLU10', { usageLimit: limit }) });
  const service = new OfferUsageService({ counter: tables.usage, stores });
  const counts = () => ({ offer: tables.offerRows[0]?.value.usageCount, code: tables.codeRows[0]?.value.usageCount });
  const uses = orderUsageOf([{ offerId: offer.id, code: 'INFLU10' }]);
  return { service, counts, uses };
}

describe('OfferUsageService (D2447)', () => {
  it("records an order's offer and code uses", async () => {
    // Arrange
    const { service, counts, uses } = setUpUsage(2);

    // Act
    const recorded = await service.recordOrderUses(ctx, scopeA, uses);

    // Assert
    expect(recorded).toEqual({ refusedOfferIds: [], refusedCodes: [], missingCodes: [] });
    expect(counts()).toEqual({ offer: 1, code: 1 });
  });

  it('reports the uses already at their limit and counts none of them', async () => {
    // Arrange
    const { service, counts, uses } = setUpUsage(1);
    await service.recordOrderUses(ctx, scopeA, uses);

    // Act
    const recorded = await service.recordOrderUses(ctx, scopeA, uses);

    // Assert
    expect(recorded).toEqual({ refusedOfferIds: uses.offerIds, refusedCodes: ['INFLU10'], missingCodes: [] });
    expect(counts()).toEqual({ offer: 1, code: 1 });
  });

  it("gives an order's uses back", async () => {
    // Arrange
    const { service, counts, uses } = setUpUsage(1);
    await service.recordOrderUses(ctx, scopeA, uses);

    // Act
    await service.releaseOrderUses(ctx, scopeA, uses);

    // Assert
    expect(counts()).toEqual({ offer: 0, code: 0 });
  });

  it("never counts a use in another business's store", async () => {
    // Arrange
    const { service, counts, uses } = setUpUsage(null);

    // Act
    const recorded = await service.recordOrderUses(stores.contextOf(scopeB), scopeB, uses);

    // Assert
    expect(recorded).toEqual({ refusedOfferIds: uses.offerIds, refusedCodes: ['INFLU10'], missingCodes: ['INFLU10'] });
    expect(counts()).toEqual({ offer: 0, code: 0 });
  });

  it('refuses uses that break the order usage bounds as InvalidQuoteRequestError', async () => {
    // Arrange
    const { service } = setUpUsage();
    const bad = { offerIds: ['1 OR 1=1'], codes: [] } as OrderUsage;

    // Act
    const recording = service.recordOrderUses(ctx, scopeA, bad);
    const releasing = service.releaseOrderUses(ctx, scopeA, bad);

    // Assert
    await expect(recording).rejects.toBeInstanceOf(InvalidQuoteRequestError);
    await expect(releasing).rejects.toBeInstanceOf(InvalidQuoteRequestError);
  });

  it('accepts the uses of an order holding every line offer, order discount and the delivery waiver a quote applies', async () => {
    // Arrange: the most distinct offers one quote applies (D2411), one free_delivery offer among them (D2445).
    const { service } = setUpUsage();
    const mostApplied = MAX_QUOTE_LINES * MAX_LINE_OFFERS_APPLIED + MAX_ORDER_DISCOUNTS_APPLIED + 1;
    const applied = Array.from({ length: mostApplied }, (_unused, index) => ({
      offerId: newId(),
      ...(index < MAX_QUOTE_CODES ? { code: `CODE${String(index)}` } : {}),
    }));
    const uses = orderUsageOf(applied);

    // Act
    const recorded = await service.recordOrderUses(ctx, scopeA, uses);
    const releasing = service.releaseOrderUses(ctx, scopeA, uses);

    // Assert
    expect(recorded.refusedOfferIds).toHaveLength(mostApplied);
    expect(recorded.refusedCodes).toEqual(applied.flatMap((use) => use.code ?? []));
    await expect(releasing).resolves.toBeUndefined();
  });
});

/** A store with three offers, ids ascending, each with one code, and a service whose counter logs every call. */
function setUpOrdered() {
  const tables = new InMemoryOfferTables();
  const [low, mid, high] = [newId(), newId(), newId()];
  for (const [id, code] of [
    [low, 'CCC'],
    [mid, 'AAA'],
    [high, 'BBB'],
  ] as const) {
    tables.offerRows.push({ ...scopeA, value: anActiveOffer({ id, method: 'codes', totalUsageLimit: 1 }) });
    tables.codeRows.push({ ...scopeA, value: aCode(id, code, { usageLimit: 1 }) });
  }
  const calls: string[] = [];
  const logged =
    <A extends unknown[]>(name: string, call: (...args: A) => Promise<boolean>) =>
    (...args: A): Promise<boolean> => {
      calls.push(`${name}:${String(args[2])}`);
      return call(...args);
    };
  const usage = tables.usage;
  const counter = {
    recordOfferUse: logged('+offer', usage.recordOfferUse.bind(usage)),
    recordCodeUse: logged('+code', usage.recordCodeUse.bind(usage)),
    releaseOfferUse: logged('-offer', usage.releaseOfferUse.bind(usage)),
    releaseCodeUse: logged('-code', usage.releaseCodeUse.bind(usage)),
    missingCodes: usage.missingCodes.bind(usage),
    lockCounters: (_ctx: unknown, _scope: unknown, codes: readonly string[]) => {
      calls.push(`lock:${codes.join(',')}`);
      return Promise.resolve();
    },
  };
  const service = new OfferUsageService({ counter, stores });
  const countOf = (id: string) => tables.offerRows.find((row) => row.value.id === id)?.value.usageCount;
  return { service, calls, low, mid, high, countOf };
}

describe('OfferUsageService lock order (D4905)', () => {
  it('takes counters in one order whatever the order applied them in: offer ids by number, then codes', async () => {
    // Arrange
    const { service, calls, low, mid, high } = setUpOrdered();
    const uses = orderUsageOf([
      { offerId: high, code: 'BBB' },
      { offerId: low, code: 'CCC' },
      { offerId: mid, code: 'AAA' },
    ]);

    // Act
    await service.recordOrderUses(ctx, scopeA, uses);
    await service.releaseOrderUses(ctx, scopeA, uses);

    // Assert
    const order = [`offer:${low}`, `offer:${mid}`, `offer:${high}`, 'code:AAA', 'code:BBB', 'code:CCC'];
    expect(calls).toEqual([...order.map((key) => `+${key}`), ...order.map((key) => `-${key}`)]);
  });

  it('moves an edited order’s uses in one ascending pass: each counter once, a kept one released then retaken', async () => {
    // Arrange
    const { service, calls, low, mid, high, countOf } = setUpOrdered();
    const held = orderUsageOf([{ offerId: high }, { offerId: mid }]);
    await service.recordOrderUses(ctx, scopeA, held);
    calls.length = 0;

    // Act
    const moved = await service.moveOrderUses(ctx, scopeA, held, orderUsageOf([{ offerId: low }, { offerId: mid }]));

    // Assert
    expect(calls).toEqual([`+offer:${low}`, `-offer:${mid}`, `+offer:${mid}`, `-offer:${high}`]);
    expect(moved).toEqual({ refusedOfferIds: [], refusedCodes: [], missingCodes: [] });
    expect([countOf(low), countOf(mid), countOf(high)]).toEqual([1, 1, 0]);
  });

  it('reports a taken offer at its limit and refuses a scope off the context channel', async () => {
    // Arrange
    const { service, low } = setUpOrdered();
    const taken = orderUsageOf([{ offerId: low }]);
    await service.recordOrderUses(ctx, scopeA, taken);

    // Act
    const moved = await service.moveOrderUses(ctx, scopeA, orderUsageOf([]), taken);
    const foreign = service.moveOrderUses(stores.contextOf(scopeB), scopeA, orderUsageOf([]), taken);

    // Assert
    expect(moved.refusedOfferIds).toEqual([low]);
    await expect(foreign).rejects.toBeInstanceOf(NoActiveStoreError);
  });

  it('reports a deleted code apart from one at its limit, both refused', async () => {
    // Arrange
    const { service, low } = setUpOrdered();
    await service.recordOrderUses(ctx, scopeA, orderUsageOf([{ offerId: low, code: 'CCC' }]));

    // Act
    const moved = await service.recordOrderUses(ctx, scopeA, { offerIds: [], codes: ['CCC', 'GONE1'] });

    // Assert
    expect(moved).toEqual({ refusedOfferIds: [], refusedCodes: ['CCC', 'GONE1'], missingCodes: ['GONE1'] });
  });

  it('locks the codes of two merged orders, more than one quote allows, once each and in code order', async () => {
    // Arrange
    const { service, calls, low } = setUpOrdered();
    const merged = { offerIds: [low], codes: ['fff', 'BBB', 'ddd', 'EEE', 'aaa', 'CCC', 'bbb'] };

    // Act
    await service.lockOrderCounters(ctx, scopeA, merged);

    // Assert
    expect(calls).toEqual(['lock:AAA,BBB,CCC,DDD,EEE,FFF']);
  });
});
