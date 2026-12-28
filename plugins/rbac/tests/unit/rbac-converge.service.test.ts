import { BUILT_IN_ROLES, toBusinessId, toSnowflake } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { RbacConvergeService, type RbacConvergePorts } from '../../application/rbac-converge.service';
import { type BusinessRole, newBuiltInRole } from '../../domain/business-role';
import { ALL_STORES_SCOPE, CONVERGE_PAGE_SIZE, ENGINE_BASE_PERMISSION } from '../../domain/constants';
import { RbacConvergeFailedError } from '../../domain/errors';
import type { ConvergeTarget } from '../../domain/ports/business-directory.port';
import { asOperationContext } from '../../domain/ports/operation-context';
import { FixedClock } from '../fakes/fixed-clock';
import { SequentialIdGenerator } from '../fakes/sequential-id-generator';

const ctx = asOperationContext({});

const target = (index: number): ConvergeTarget => ({
  id: toBusinessId(String(1000 + index)),
  ownerRoleId: index,
  ownerAdministratorId: index,
});

function serviceOver(all: readonly ConvergeTarget[]) {
  const page = vi.fn((_ctx: unknown, afterId: string | undefined, limit: number) => {
    const start = afterId === undefined ? 0 : all.findIndex(({ id }) => id === afterId) + 1;
    return Promise.resolve(all.slice(start, start + limit));
  });
  const service = new RbacConvergeService({ directory: { page } } as unknown as RbacConvergePorts);
  return { service, page };
}

describe('RbacConvergeService.convergeAll', () => {
  it('visits every business across pages, counting those that changed', async () => {
    const all = Array.from({ length: CONVERGE_PAGE_SIZE + 1 }, (_unused, index) => target(index));
    const { service, page } = serviceOver(all);
    const visit = vi
      .spyOn(service, 'convergeBusiness')
      .mockImplementation((_ctx, { id }) => Promise.resolve(id === all[0]?.id));

    const report = await service.convergeAll(ctx);

    expect(report).toEqual({ businesses: all.length, changed: 1 });
    expect(page).toHaveBeenCalledTimes(2);
    expect(visit).toHaveBeenCalledTimes(all.length);
  });

  it('carries on past a failing business and reports every failure at the end', async () => {
    const all = [target(1), target(2), target(3)];
    const { service } = serviceOver(all);
    vi.spyOn(service, 'convergeBusiness').mockImplementation((_ctx, { id }) =>
      id === all[0]?.id ? Promise.reject(new Error('boom')) : Promise.resolve(true),
    );

    const failure = await service.convergeAll(ctx).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RbacConvergeFailedError);
    expect(failure).toMatchObject({
      businesses: 3,
      changed: 2,
      failures: [{ businessId: all[0]?.id, reason: 'boom' }],
    });
  });

  it('states how many failures its message leaves out', () => {
    const failures = Array.from({ length: 25 }, (_unused, index) => ({ businessId: target(index).id, reason: 'boom' }));

    expect(new RbacConvergeFailedError(25, 0, failures).message).toContain('and 5 more');
  });
});

function businessHolding(stored: BusinessRole[]) {
  const owner = stored.find(({ builtInKey }) => builtInKey === 'owner');
  const update = vi.fn(() => Promise.resolve());
  const flushAdministrators = vi.fn(() => Promise.resolve());
  const binding = { id: toSnowflake('900'), businessRoleId: owner?.id, scope: ALL_STORES_SCOPE, vendureRoleId: 1 };
  const service = new RbacConvergeService({
    lock: { acquire: () => Promise.resolve() },
    roles: {
      insert: () => Promise.reject(new Error('every built-in is stored')),
      all: () => Promise.resolve(stored),
      findBuiltIn: (_ctx: unknown, _scope: unknown, key: string) =>
        Promise.resolve(stored.find(({ builtInKey }) => builtInKey === key)),
      update,
    },
    bindings: { allBindings: () => Promise.resolve([binding]) },
    assignments: { isAssigned: () => Promise.resolve(true), holdersOf: () => Promise.resolve([42]) },
    engine: {
      reuseActorFor: () => Promise.resolve(),
      ownerPermissions: () => [],
      describeRole: () => Promise.resolve({ permissions: [ENGINE_BASE_PERMISSION], channelIds: [] }),
    },
    directory: { storeChannelIds: () => Promise.resolve([]) },
    transaction: { run: (_ctx: unknown, _scope: unknown, work: (tx: typeof ctx) => unknown) => work(ctx) },
    flusher: { flushAdministrators },
    ids: new SequentialIdGenerator(),
    clock: new FixedClock(new Date('2026-12-28T10:00:00Z')),
    templates: BUILT_IN_ROLES,
  } as unknown as RbacConvergePorts);
  return { service, update, flushAdministrators };
}

describe('RbacConvergeService.convergeBusiness', () => {
  const shipped = BUILT_IN_ROLES.map((template, index) =>
    newBuiltInRole(template, toSnowflake(String(index + 1)), new Date('2026-01-01T00:00:00Z')),
  );
  const storedWith = (change: Partial<BusinessRole>) =>
    shipped.map((role) => (role.builtInKey === 'manager' ? { ...role, ...change } : role));

  it.each([
    ['description', { description: 'What a manager could do before' }],
    ['name', { name: 'Boss', nameKey: 'boss' }],
  ])('brings a changed %s to the stored role and leaves the sessions of its holders alone', async (_text, stale) => {
    const { service, update, flushAdministrators } = businessHolding(storedWith(stale));
    const manager = shipped.find(({ builtInKey }) => builtInKey === 'manager');

    const isChanged = await service.convergeBusiness(ctx, target(1));

    const { name, nameKey, description, permissions } = manager as BusinessRole;
    expect(update).toHaveBeenCalledExactlyOnceWith(ctx, { businessId: target(1).id }, manager?.id, {
      name,
      nameKey,
      description,
      permissions,
      updatedAt: new Date('2026-12-28T10:00:00Z'),
    });
    expect([isChanged, flushAdministrators.mock.calls]).toEqual([false, [[[]]]]);
  });

  it('flushes the holders of a role whose permissions changed', async () => {
    const { service, update, flushAdministrators } = businessHolding(storedWith({ permissions: ['orders.view'] }));

    expect(await service.convergeBusiness(ctx, target(1))).toBe(true);
    expect(update).toHaveBeenCalledOnce();
    expect(flushAdministrators).toHaveBeenCalledExactlyOnceWith([42]);
  });

  it('writes nothing when every role is as shipped', async () => {
    const { service, update } = businessHolding(shipped);

    expect(await service.convergeBusiness(ctx, target(1))).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
