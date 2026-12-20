import { BAN_CAPABILITY_REGISTRAR } from '@cod/plugin-order-ops';
import { requirePermission } from '@cod/plugin-rbac/guard';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey } from '@cod/shared';
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { OrderBanCapability } from '../../infrastructure/order-ban-capability.adapter';
import { customersSuite } from './customers-api-kit';

/** A read of what the order pages would ask the registered capability, as the signed-in caller (the unit under test). */
@Controller('standings-probe')
class StandingsProbe {
  constructor(@Inject(OrderBanCapability) private readonly capability: OrderBanCapability) {}

  @Get()
  @requirePermission('orders.view')
  async read(@Ctx() ctx: RequestContext, @Query('phones') phones: string): Promise<Record<string, unknown>> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    return Object.fromEntries(await this.capability.standingsOf(scope, phones.split(',')));
  }
}

const registered: unknown[] = [];
const suite = customersSuite(957, {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  controllers: [StandingsProbe],
  fakes: [
    OrderBanCapability,
    { provide: BAN_CAPABILITY_REGISTRAR, useValue: { register: (capability: unknown) => registered.push(capability) } },
  ],
});

const CLEAR = '+213555000011';
const BANNED = '+213555000012';
/** Banned in business B and clear in business A, or the other way round: the standing is never shared. */
const SHARED = '+213555000013';
const UNKNOWN = '+213555000014';
const PHONES = [CLEAR, BANNED, SHARED, UNKNOWN].join(',');

/** Every key the block endpoint and spam's ban authority ask, on every store. */
const BLOCKER: readonly PermissionKey[] = [
  'orders.view',
  'orders.customers.view',
  'orders.customers.manage',
  'orders.spam.manage',
  'orders.spam.view-phone',
];

describe('the order pages\' ban capability (#525, D4706, D4718)', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    const [s1, s2] = a.stores;
    ids['clear'] = await suite.kit.plant({ business: a, stores: [s1], phone: CLEAR });
    ids['banned'] = await suite.kit.plant({
      business: a,
      stores: [s1],
      phone: BANNED,
      columns: { isBanned: true, banReason: 'abusive' },
    });
    ids['sharedA'] = await suite.kit.plant({ business: a, stores: [s2], phone: SHARED });
    ids['sharedB'] = await suite.kit.plant({
      business: b,
      stores: [b.stores[0]],
      phone: SHARED,
      columns: { isBanned: true, banReason: 'fake_orders' },
    });
  });

  const standingsAs = async (): Promise<Record<string, Record<string, unknown>>> => {
    const answer = await suite.kit.rest('GET', `/standings-probe?phones=${encodeURIComponent(PHONES)}`);
    expect(answer.status).toBe(200);
    return answer.body as Record<string, Record<string, unknown>>;
  };

  it('registers itself on order-ops\' registrar', () => {
    // Assert: `server.init` boots the app twice (once to populate data, then the one under test) into this shared array,
    // so one registration per boot is expected; the real registrar throws on a second one in a single app.
    expect(registered.length).toBeGreaterThan(0);
    expect(registered.every((capability) => capability instanceof OrderBanCapability)).toBe(true);
  });

  it('shows a blocker each standing of its own business, and the customer to block where it may', async () => {
    // Arrange
    await suite.kit.signInAsMember(suite.fixtures.a, BLOCKER);

    // Act
    const answer = await standingsAs();

    // Assert
    expect(answer[CLEAR]).toEqual({ isBanned: false, banReason: null, customerId: ids['clear'], canBlock: true });
    expect(answer[BANNED]).toEqual({ isBanned: true, banReason: 'abusive', customerId: null, canBlock: false });
    expect(answer[UNKNOWN]).toEqual({ isBanned: false, banReason: null, customerId: null, canBlock: false });
    // The customer of SHARED ordered in store 2 only: this member manages every store, so it may block it.
    expect(answer[SHARED]).toEqual({ isBanned: false, banReason: null, customerId: ids['sharedA'], canBlock: true });
  });

  it("never shows business B's ban on business A's phone, nor A's on B's", async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.b);

    // Act
    const inB = await standingsAs();

    // Assert
    expect(inB[SHARED]).toMatchObject({ isBanned: true, banReason: 'fake_orders' });
    expect(inB[BANNED]).toMatchObject({ isBanned: false, banReason: null, canBlock: false });
    expect(inB[CLEAR]).toMatchObject({ isBanned: false, customerId: null });
    expect(JSON.stringify(inB)).not.toContain(ids['sharedA'] ?? 'x');
    expect(JSON.stringify(inB)).not.toContain('abusive');
  });

  it('shows a viewer with orders.spam.view on every store the bans, never the customer nor the block', async () => {
    // Arrange
    await suite.kit.signInAsMember(suite.fixtures.a, ['orders.view', 'orders.spam.view']);

    // Act
    const answer = await standingsAs();

    // Assert
    expect(answer[BANNED]).toEqual({ isBanned: true, banReason: 'abusive', customerId: null, canBlock: false });
    expect(answer[CLEAR]).toEqual({ isBanned: false, banReason: null, customerId: null, canBlock: false });
  });

  it('shows a manager without spam ban authority no block, though it sees the ban it may learn', async () => {
    // Arrange
    await suite.kit.signInAsMember(suite.fixtures.a, [
      'orders.view',
      'orders.customers.view',
      'orders.customers.manage',
      'orders.spam.view',
    ]);

    // Act
    const answer = await standingsAs();

    // Assert
    expect(answer[CLEAR]).toEqual({ isBanned: false, banReason: null, customerId: null, canBlock: false });
    expect(answer[BANNED]).toMatchObject({ isBanned: true, canBlock: false });
  });

  it('offers no block to a manager who cannot view the customer: the dialog could not load', async () => {
    // Arrange
    await suite.kit.signInAsMember(
      suite.fixtures.a,
      BLOCKER.filter((key) => key !== 'orders.customers.view'),
    );

    // Act
    const answer = await standingsAs();

    // Assert
    expect(answer[CLEAR]).toEqual({ isBanned: false, banReason: null, customerId: null, canBlock: false });
    expect(answer[BANNED]).toMatchObject({ isBanned: true });
  });

  it('tells a caller who holds nothing on the standing, or the keys on one store only, nothing at all', async () => {
    // Arrange
    const [s1] = suite.fixtures.a.stores;
    await suite.kit.signInAsMember(suite.fixtures.a, ['orders.view']);
    const bare = await standingsAs();
    await suite.kit.signInAsMember(suite.fixtures.a, BLOCKER, [s1]);

    // Act
    const oneStore = await standingsAs();

    // Assert
    expect([bare, oneStore]).toEqual([{}, {}]);
  });
});
