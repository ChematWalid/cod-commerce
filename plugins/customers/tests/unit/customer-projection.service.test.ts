import { type TenantScope, toBusinessId } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectionWorld } from '../fakes/projection-world';

const A: TenantScope = { businessId: toBusinessId('9501') };
const B: TenantScope = { businessId: toBusinessId('9502') };
const PHONE = '+213661000101';
const OTHER = '+213661000102';

describe('customer projection (D4700, D4706)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('makes a New customer of a first order and a Repeat one of a second', async () => {
    // Arrange
    const world = projectionWorld();
    const first = world.place(A, PHONE, 'Pending');

    // Act
    await world.orderChanged(A, first);
    const afterFirst = { ...world.rowOf(A, PHONE) };
    await world.orderChanged(A, world.place(A, PHONE, 'Pending'));

    // Assert
    expect(afterFirst).toMatchObject({ ordersCount: 1 });
    expect(world.rowOf(A, PHONE)).toMatchObject({ ordersCount: 2, inProgressCount: 2, name: 'Buyer' });
  });

  it('counts spent from delivered orders only, and the returned ones with their date', async () => {
    // Arrange
    const world = projectionWorld();
    const delivered = world.place(A, PHONE, 'Pending', 3000);
    const returned = world.place(A, PHONE, 'Pending', 5000);
    world.move(delivered, 'Delivered');
    world.move(returned, 'Returned');

    // Act
    await world.orderChanged(A, delivered);
    await world.orderChanged(A, returned);

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({
      deliveredCount: 1,
      returnedCount: 1,
      inProgressCount: 0,
      spent: 3000,
    });
    expect(world.rowOf(A, PHONE)).toMatchObject({ lastReturnedAt: expect.any(Date) as unknown });
  });

  it('writes the same row when a delivery is retried, and the latest counts when an older event arrives last', async () => {
    // Arrange
    const world = projectionWorld();
    const order = world.place(A, PHONE, 'Pending', 2000);
    await world.orderChanged(A, order);
    world.move(order, 'Delivered');
    await world.orderChanged(A, order);
    const settled = { ...world.rowOf(A, PHONE) };

    // Act: the placed event retried twice, after the delivery was projected
    await world.orderChanged(A, order);
    await world.orderChanged(A, order);

    // Assert
    expect(world.rowOf(A, PHONE)).toEqual(settled);
    expect(settled).toMatchObject({ ordersCount: 1, deliveredCount: 1, spent: 2000 });
  });

  it('serialises two deliveries of one phone on its row lock, so both end counted', async () => {
    // Arrange
    const world = projectionWorld();
    const first = world.place(A, PHONE, 'Pending', 1000);
    const second = world.place(A, PHONE, 'Pending', 1500);
    world.move(first, 'Delivered');
    world.move(second, 'Delivered');

    // Act
    await Promise.all([world.orderChanged(A, first), world.orderChanged(A, second)]);

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ deliveredCount: 2, spent: 2500 });
    // The second waits on the first's lock: it reads the counts only once the first has written them.
    expect(world.calls()).toEqual(['lock', 'lock', 'stats', 'counters', 'stats', 'counters']);
  });

  it('skips an order it cannot find, writing nothing', async () => {
    // Arrange
    const world = projectionWorld();
    const foreign = world.place(B, PHONE, 'Pending');

    // Act
    const outcome = await world.orderChanged(A, foreign);

    // Assert
    expect(outcome).toBe('skipped');
    expect(world.rowOf(A, PHONE)).toBeUndefined();
  });

  it('keeps the ban when a late unban of an older block arrives after the re-ban', async () => {
    // Arrange
    const world = projectionWorld();
    world.ban(A, PHONE, { reason: 'fake_orders', since: new Date('2026-12-02T00:00:00Z') });

    // Act: the re-ban's event, then the first block's unban, delivered late
    await world.banChanged(A, PHONE);
    await world.banChanged(A, PHONE);

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ isBanned: true, banReason: 'fake_orders' });
  });

  it('lists a phone banned before any order, with no orders, and clears the ban once lifted', async () => {
    // Arrange
    const world = projectionWorld();
    world.ban(A, OTHER, { reason: 'abusive', since: new Date('2026-12-02T00:00:00Z') });

    // Act
    await world.banChanged(A, OTHER);
    const stub = { ...world.rowOf(A, OTHER) };
    world.unban(A, OTHER);
    await world.banChanged(A, OTHER);

    // Assert
    expect(stub).toMatchObject({ isBanned: true, ordersCount: 0, name: null });
    expect(world.rowOf(A, OTHER)).toMatchObject({ isBanned: false, banReason: null, bannedAt: null });
  });

  it('never writes the note or the ban when it recounts orders', async () => {
    // Arrange
    const world = projectionWorld();
    world.ban(A, PHONE, { reason: 'abusive', since: new Date('2026-12-02T00:00:00Z') });
    await world.banChanged(A, PHONE);
    world.noteOn(A, PHONE, 'call after 18:00');

    // Act
    await world.orderChanged(A, world.place(A, PHONE, 'Pending'));

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ isBanned: true, internalNote: 'call after 18:00', ordersCount: 1 });
  });

  it('rebuilds every phone of every business to what the events would have written', async () => {
    // Arrange
    const live = projectionWorld();
    const rebuilt = projectionWorld();
    for (const world of [live, rebuilt]) {
      const delivered = world.place(A, PHONE, 'Pending', 4000);
      world.move(delivered, 'Delivered');
      world.place(A, OTHER, 'Cancelled');
      world.place(B, PHONE, 'Pending');
      world.ban(A, OTHER, { reason: 'refused_delivery', since: new Date('2026-12-03T00:00:00Z') });
    }
    for (const id of live.orderIds()) await live.orderChanged(live.scopeOfOrder(id), id);
    await live.banChanged(A, OTHER);

    // Act
    const outcome = await rebuilt.projection.rebuildAll();

    // Assert
    expect(outcome).toEqual({ businesses: 2, phones: 3, failed: 0, failedPhones: 0, stopped: false });
    expect(rebuilt.rows()).toEqual(live.rows());
  });

  it('leaves no ghost New customer on the old phone once a contact edit moved its only order (D4714)', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['Date'] });
    const world = projectionWorld();
    const order = world.place(A, PHONE, 'Pending');
    await world.orderChanged(A, order);
    world.edit(order, { phone: OTHER });
    await world.orderChanged(A, order);
    vi.advanceTimersByTime(1000);

    // Act
    const outcome = await world.projection.rebuildAll();

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ ordersCount: 0, inProgressCount: 0, name: null, wilayaCode: null });
    expect(world.rowOf(A, OTHER)).toMatchObject({ ordersCount: 1, name: 'Buyer' });
    expect(outcome).toEqual({ businesses: 1, phones: 2, failed: 0, failedPhones: 0, stopped: false });
  });

  it('keeps the contact of a phone without orders that holds a note or a ban, counters zeroed', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['Date'] });
    const world = projectionWorld();
    const noted = world.place(A, PHONE, 'Pending');
    const banned = world.place(A, OTHER, 'Pending');
    for (const id of [noted, banned]) await world.orderChanged(A, id);
    world.noteOn(A, PHONE, 'call after 18:00');
    world.ban(A, OTHER, { reason: 'abusive', since: new Date('2026-12-02T00:00:00Z') });
    world.edit(noted, { phone: '+213661000199' });
    world.edit(banned, { phone: '+213661000198' });
    vi.advanceTimersByTime(1000);

    // Act
    await world.projection.rebuildAll();

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ ordersCount: 0, name: 'Buyer', internalNote: 'call after 18:00' });
    expect(world.rowOf(A, OTHER)).toMatchObject({ ordersCount: 0, name: 'Buyer', isBanned: true });
  });

  it("updates spent when an edit changes a delivered order's total", async () => {
    // Arrange
    const world = projectionWorld();
    const order = world.place(A, PHONE, 'Pending', 3000);
    world.move(order, 'Delivered');
    await world.orderChanged(A, order);
    world.edit(order, { total: 4500 });

    // Act
    await world.orderChanged(A, order);

    // Assert
    expect(world.rowOf(A, PHONE)).toMatchObject({ spent: 4500, deliveredCount: 1 });
  });

  it('counts a business whose rebuild fails and goes on with the next', async () => {
    // Arrange
    const world = projectionWorld({ failingBusiness: A.businessId });
    world.place(A, PHONE, 'Pending');
    world.place(B, PHONE, 'Pending');

    // Act
    const outcome = await world.projection.rebuildAll();

    // Assert
    expect(outcome).toEqual({ businesses: 2, phones: 1, failed: 1, failedPhones: 0, stopped: false });
    expect(world.failures()).toEqual([A.businessId]);
    expect(world.rowOf(B, PHONE)).toMatchObject({ ordersCount: 1 });
  });

  it('goes past a phone that fails: the others are recounted, stale rows zeroed, the failure counted once', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['Date'] });
    const world = projectionWorld({ failingPhone: PHONE });
    const stale = world.place(A, '+213661000103', 'Pending');
    await world.orderChanged(A, stale);
    world.edit(stale, { phone: '+213661000104' });
    world.place(A, PHONE, 'Pending');
    world.place(A, OTHER, 'Pending');
    vi.advanceTimersByTime(1000);

    // Act
    const outcome = await world.projection.rebuildAll();

    // Assert: the failing phone sorts first, so everything after it still ran
    expect(world.rowOf(A, OTHER)).toMatchObject({ ordersCount: 1 });
    expect(world.rowOf(A, '+213661000103')).toMatchObject({ ordersCount: 0 });
    expect(outcome).toEqual({ businesses: 1, phones: 3, failed: 1, failedPhones: 1, stopped: false });
    expect(world.rebuilt()).toEqual(['failed']);
    expect(world.failures()).toEqual([A.businessId]);
  });

  it('counts the businesses it rebuilt and failed, one counter value each', async () => {
    // Arrange
    const world = projectionWorld({ failingBusiness: A.businessId });
    world.place(A, PHONE, 'Pending');
    world.place(B, PHONE, 'Pending');

    // Act
    await world.projection.rebuildAll();

    // Assert
    expect(world.rebuilt()).toEqual(['failed', 'rebuilt']);
  });

  it('stops between two businesses past its budget, keeps its place, and the next run resumes after it', async () => {
    // Arrange
    const world = projectionWorld();
    world.place(A, PHONE, 'Pending');
    world.place(B, PHONE, 'Pending');
    world.slowBusinesses(1000);

    // Act
    const first = await world.projection.rebuildAll(1000);
    const placeAfterFirst = world.cursor();
    const second = await world.projection.rebuildAll(1000);

    // Assert
    expect(first).toEqual({ businesses: 1, phones: 1, failed: 0, failedPhones: 0, stopped: true });
    expect(placeAfterFirst).toBe(A.businessId);
    expect(second).toEqual({ businesses: 1, phones: 1, failed: 0, failedPhones: 0, stopped: false });
    expect(world.rowOf(B, PHONE)).toMatchObject({ ordersCount: 1 });
    expect(world.cursor()).toBeUndefined();
    expect(world.runs()).toEqual(['stopped', 'complete']);
  });
});
