import {
  type AssignmentMode,
  type AssignmentRuleView,
  DISTRIBUTION_DEFAULTS,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { AssignPlacedService } from '../../application/assign-placed.service';
import { AssignmentRecorder } from '../../application/assignment-recorder';
import type { MemberSkipReason } from '../../domain/constants';
import type { AssignableMember } from '../../domain/ports/assignable-members.port';
import type {
  AssigneeChange,
  AssignmentOrderFacts,
  AssignmentOrders,
  AssignOutcome,
} from '../../domain/ports/assignment-orders.port';
import type { AssignmentStore, StoredAssignmentSettings } from '../../domain/ports/assignment-store.port';
import type { AssignmentTimelineEntry } from '../../domain/ports/assignment-timeline.port';
import { member } from './member-fixture';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };
const NOW = new Date('2026-03-01T10:00:00.000Z');

const fresh = (overrides: Partial<AssignmentOrderFacts> = {}): AssignmentOrderFacts => ({
  codOrderId: '500',
  storeId: '10',
  status: 'Pending',
  isSpam: false,
  assigneeId: null,
  assignedAt: null,
  hops: 0,
  flagged: false,
  lastTouchedAt: null,
  createdAt: NOW,
  wilayaCode: '16',
  source: 'storefront',
  total: 5000,
  productIds: ['7'],
  ...overrides,
});

/** Every port of a pick in memory, recording the calls in order. */
class World implements AssignmentOrders, AssignmentStore {
  order: AssignmentOrderFacts | undefined = fresh();
  members: AssignableMember[] = [member('1'), member('2'), member('3')];
  open = new Map([
    ['1', 2],
    ['2', 0],
    ['3', 1],
  ]);
  stored: StoredAssignmentSettings | null = {
    settings: { ...DISTRIBUTION_DEFAULTS, mode: 'evenly' },
    turnPointer: null,
  };
  rules: AssignmentRuleView[] = [];
  managerMemberIds: string[] = [];
  readonly calls: string[] = [];
  readonly assigned: AssigneeChange[] = [];
  readonly rows: AssignmentTimelineEntry[] = [];
  readonly pointers: (string | null)[] = [];
  readonly unassigned: MemberSkipReason[][] = [];

  lockBusiness(): Promise<void> {
    this.calls.push('lock');
    return Promise.resolve();
  }
  settingsOf(): Promise<StoredAssignmentSettings | null> {
    return Promise.resolve(this.stored);
  }
  savePointer(_scope: TenantScope, id: string | null): Promise<void> {
    this.pointers.push(id);
    return Promise.resolve();
  }
  rulesOf(): Promise<readonly AssignmentRuleView[]> {
    return Promise.resolve(this.rules);
  }
  factsOf(_scope: TenantScope, _id: string, { lock }: { readonly lock: boolean }) {
    this.calls.push(lock ? 'facts-locked' : 'facts');
    return Promise.resolve(this.order);
  }
  openCountsByAssignee(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(this.open);
  }
  assign(_scope: TenantScope, _id: string, change: AssigneeChange): Promise<AssignOutcome> {
    this.assigned.push(change);
    return Promise.resolve('assigned');
  }

  service(): AssignPlacedService {
    return new AssignPlacedService({
      store: this,
      orders: this,
      members: { list: () => Promise.resolve(this.members) },
      managers: { of: () => Promise.resolve(this.managerMemberIds) },
      recorder: new AssignmentRecorder({ append: (_scope, entry) => Promise.resolve(void this.rows.push(entry)) }),
      signals: {
        assigned: () => undefined,
        unassignedLeft: ({ skips }) => void this.unassigned.push([...skips]),
        settingsInvalid: () => undefined,
        picking: (work) => work(),
      },
      clock: () => NOW,
    });
  }

  withMode(mode: AssignmentMode, turnPointer: string | null = null): void {
    this.stored = { settings: { ...DISTRIBUTION_DEFAULTS, mode }, turnPointer };
  }
}

describe('AssignPlacedService (D4409, D4410)', () => {
  let world: World;

  beforeEach(() => {
    world = new World();
  });

  it('takes the business lock before it locks the order row', async () => {
    // Act
    await world.service().assign(SCOPE, '500');

    // Assert
    expect(world.calls).toEqual(['lock', 'facts-locked']);
  });

  it('writes nothing in mode nobody', async () => {
    // Arrange
    world.withMode('nobody');

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: null });
    expect(world.assigned).toEqual([]);
    expect(world.rows).toEqual([]);
    expect(world.unassigned).toEqual([]);
  });

  it('leaves the order alone when the business saved no settings (default mode nobody)', async () => {
    // Arrange
    world.stored = null;

    // Act
    await world.service().assign(SCOPE, '500');

    // Assert
    expect(world.assigned).toEqual([]);
  });

  it('writes a decided assignee with reason evenly and a system timeline row', async () => {
    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'evenly' });
    expect(world.assigned).toEqual([{ assigneeId: '2', at: NOW, resetHops: false, onlyIfNeverAssigned: true }]);
    expect(world.rows).toEqual([
      {
        codOrderId: '500',
        storeId: '10',
        actorKind: 'system',
        actorId: null,
        payload: { fromAssigneeId: null, toAssigneeId: '2', how: 'auto', reason: 'evenly', ruleId: null, hop: null },
      },
    ]);
    expect(world.pointers).toEqual([]);
  });

  it('saves the new pointer in turn', async () => {
    // Arrange
    world.withMode('in-turn', '1');

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'in-turn', pointer: '2' });
    expect(world.pointers).toEqual(['2']);
  });

  it('maps product managers from team-member ids to administrator ids', async () => {
    // Arrange
    world.managerMemberIds = ['m3'];

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: '3', reason: 'product-manager' });
  });

  it('leaves the order unassigned and reports why when no member is eligible', async () => {
    // Arrange
    world.members = [member('1', { receivingOrders: false }), member('2', { ordersView: null })];

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: null });
    expect(world.assigned).toEqual([]);
    expect(world.rows).toEqual([]);
    expect(world.unassigned).toEqual([['paused', 'no-order-access']]);
  });

  it.each([
    ['confirmed', { status: 'Confirmed' as const }],
    ['spam', { isSpam: true }],
    ['already assigned once', { assignedAt: NOW, assigneeId: '1' }],
    ['unassigned by hand', { assignedAt: NOW }],
  ])('skips an order that is %s', async (_label, overrides) => {
    // Arrange
    world.order = fresh(overrides);

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toBe('skipped');
    expect(world.assigned).toEqual([]);
  });

  it('skips an order the business does not have', async () => {
    // Arrange
    world.order = undefined;

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toBe('skipped');
  });

  it('keeps a Scheduled order open for a pick', async () => {
    // Arrange
    world.order = fresh({ status: 'Scheduled' });

    // Act
    const decision = await world.service().assign(SCOPE, '500');

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2' });
  });
});
