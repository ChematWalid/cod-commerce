import { randomUUID } from 'node:crypto';
import { type PublicOrderDraft, toBusinessId, toStoreId } from '@cod/shared';
import { QueryFailedError } from 'typeorm';
import { IntakeService } from '../../application/intake.service';
import { IntakeSpoolReplayService } from '../../application/intake-spool-replay.service';
import { IntakeSpoolService } from '../../application/intake-spool.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import { SpoolScopeMismatchError } from '../../domain/errors';
import type { IntakeClaim, TokenVerdict } from '../../domain/intake';
import type { CodOrderStore } from '../../domain/ports/cod-order-store.port';
import type { SpoolReplayOutcome } from '../../domain/ports/intake-flow-meter.port';
import type { IntakeHoldStore } from '../../domain/ports/intake-hold-store.port';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import type { IntakeSpoolPort, SpoolAppendOutcome } from '../../domain/ports/intake-spool.port';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { DefaultSpamGate, type SpamGate } from '../../domain/spam-gate';
import { type SpoolEntry, type SpooledEntry, spoolEntryFromFields, spoolFieldsOf } from '../../domain/spool';
import {
  A_CONTEXT,
  type GuardFindings,
  NO_TWIN,
  recordingGuards,
  recordingPricing,
  recordingTransactionPorts,
  type StepLog,
} from './recording-ports';
import { aDraft, aVerifiedToken } from './intake-fixtures';

export const SPOOL_SCOPE = {
  businessId: toBusinessId('4100000000000000001'),
  storeId: toStoreId('4200000000000000001'),
};

/** What node-postgres and TypeORM throw when an operator shuts the server down (`57P01`). */
export const postgresDown = (): Error =>
  new QueryFailedError(
    'BEGIN',
    [],
    Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' }),
  );

/** The Postgres-backed steps a test can make fail with {@link postgresDown}. */
export type PostgresStep = 'findClaim' | 'verify' | 'quote' | 'transaction';

/** An in-memory spool stream: entries kept as the codec writes them, ids in order, one per quote hash. */
export class FakeSpool implements IntakeSpoolPort {
  readonly entries = new Map<string, string[]>();
  readonly dead = new Map<string, string>();
  readonly attempts = new Map<string, number>();
  failAppend = false;
  failRemove = false;
  private readonly hashes = new Set<string>();
  private sequence = 0;

  append(entry: SpoolEntry): Promise<SpoolAppendOutcome> {
    if (this.failAppend) return Promise.reject(new Error('Connection is closed.'));
    if (this.hashes.has(entry.quoteHash)) return Promise.resolve('duplicate');
    this.hashes.add(entry.quoteHash);
    this.appendRaw(spoolFieldsOf(entry));
    return Promise.resolve('appended');
  }

  isSpooled(quoteHash: string): Promise<boolean> {
    return Promise.resolve(this.hashes.has(quoteHash));
  }

  /** Writes raw fields, as another writer of the key could. */
  appendRaw(fields: string[]): void {
    this.sequence += 1;
    this.entries.set(`1-${String(this.sequence)}`, fields);
  }

  oldest(count: number, after: string | null): ReturnType<IntakeSpoolPort['oldest']> {
    const ids = [...this.entries.keys()];
    const start = after === null ? 0 : ids.indexOf(after) + 1;
    const page = ids.slice(start, start + count);
    return Promise.resolve(
      page.map((streamId) => ({ streamId, entry: spoolEntryFromFields(this.entries.get(streamId) ?? []) })),
    );
  }

  remove({ streamId, entry }: SpooledEntry): Promise<void> {
    if (this.failRemove) return Promise.reject(new Error('Connection is closed.'));
    this.entries.delete(streamId);
    this.attempts.delete(streamId);
    if (entry !== null) this.hashes.delete(entry.quoteHash);
    return Promise.resolve();
  }

  failedAttempt(streamId: string): Promise<number> {
    const attempts = (this.attempts.get(streamId) ?? 0) + 1;
    this.attempts.set(streamId, attempts);
    return Promise.resolve(attempts);
  }

  async deadLetter(spooled: SpooledEntry, reason: string): Promise<void> {
    this.dead.set(spooled.streamId, reason);
    await this.remove(spooled);
  }

  length(): Promise<number> {
    return Promise.resolve(this.entries.size);
  }
}

/** The Postgres side of the world: committed claims by quote hash, and the steps that fail while it is down. */
export class FakePostgres {
  readonly claims = new Map<string, IntakeClaim>();
  readonly down = new Set<PostgresStep>();
  /** The context each hold was written in. */
  readonly holdContexts: OperationContext[] = [];

  /** Throws {@link postgresDown} when `step` is down. */
  guard(step: PostgresStep): void {
    if (this.down.has(step)) throw postgresDown();
  }
}

/** A read model whose claims are the world's committed ones, so a second replay finds the first one's order. */
function claimingOrders(steps: StepLog, postgres: FakePostgres): CodOrderStore {
  const recording = recordingTransactionPorts(steps).orders;
  return {
    ...recording,
    findClaim: (_ctx, _scope, quoteHash) => {
      steps.push('findClaim');
      postgres.guard('findClaim');
      return Promise.resolve((quoteHash === null ? undefined : postgres.claims.get(quoteHash)) ?? null);
    },
    insertOrder: (_ctx, { order }) => {
      steps.push('insertCodOrder');
      const id = `51000000000000${String(postgres.claims.size + 1).padStart(5, '0')}`;
      postgres.claims.set(order.quoteHash ?? id, {
        kind: 'order',
        id,
        orderNumber: '#00000001',
        deviceId: order.deviceId,
        createdAt: order.createdAt,
      });
      return Promise.resolve(id);
    },
  };
}

function claimingHolds(steps: StepLog, postgres: FakePostgres): IntakeHoldStore {
  return {
    insert: (ctx, hold) => {
      steps.push(`insertHold:${hold.reasons.join(',')}`);
      postgres.holdContexts.push(ctx);
      const id = `52000000000000${String(postgres.claims.size + 1).padStart(5, '0')}`;
      const answer = { id, ...hold.answer };
      const { deviceId, reasons, createdAt } = hold;
      postgres.claims.set(hold.quoteHash, { kind: 'hold', id, deviceId, reasons, createdAt, answer });
      return Promise.resolve(id);
    },
    delete: () => Promise.resolve(true),
  };
}

/** What a world varies: the token verdict, the screening's findings, the fresh quotes and the gate. */
export interface WorldOptions extends GuardFindings {
  readonly verdict?: TokenVerdict;
  readonly pricing?: ReturnType<typeof recordingPricing>;
  readonly gate?: SpamGate;
}

/** The context the replay task runs in, and the storefront context of an active store. */
export const TASK_CONTEXT = A_CONTEXT;
export const STORE_CONTEXT = asOperationContext({ store: SPOOL_SCOPE.storeId });

/** What the replay logged, by level. */
export interface ReplayLog {
  readonly warnings: string[];
  readonly errors: string[];
  readonly outcomes: SpoolReplayOutcome[];
}

/** The spool, its replay and the intake under them, over recording fakes and one fake Postgres. */
export interface SpoolWorld {
  readonly steps: StepLog;
  readonly spool: FakeSpool;
  readonly postgres: FakePostgres;
  readonly flag: { on: boolean };
  /** Whether the store still takes orders, and whether looking it up fails with a non-database error. */
  readonly store: { active: boolean; broken: boolean; foreign: boolean };
  readonly meter: { count: number };
  readonly intake: IntakeService;
  readonly service: IntakeSpoolService;
  readonly replay: IntakeSpoolReplayService;
  readonly log: ReplayLog;
}

/** Pricing whose database steps fail while the fake Postgres has them down. */
function guardedPricing(base: IntakePricingPort, postgres: FakePostgres): IntakePricingPort {
  return {
    ...base,
    verify: async (...args) => {
      postgres.guard('verify');
      return base.verify(...args);
    },
    quote: async (...args) => {
      postgres.guard('quote');
      return base.quote(...args);
    },
  };
}

/** The intake transaction over the fake Postgres: it cannot begin while `transaction` is down. */
function placementOf(steps: StepLog, postgres: FakePostgres): IntakeTransaction {
  const ports = recordingTransactionPorts(steps);
  return new IntakeTransaction({
    ...ports,
    transactions: {
      run: async (ctx, scope, work) => {
        postgres.guard('transaction');
        return ports.transactions.run(ctx, scope, work);
      },
    },
    orders: claimingOrders(steps, postgres),
    holds: claimingHolds(steps, postgres),
  });
}

const NO_CACHE = { peek: () => Promise.resolve(null), remember: () => Promise.resolve() };

/** A world whose token is refused by default; `options` change the verdict, the screening and the quotes. */
export function spoolWorld(options: WorldOptions = {}): SpoolWorld {
  const steps: StepLog = [];
  const log: ReplayLog = { warnings: [], errors: [], outcomes: [] };
  const postgres = new FakePostgres();
  const spool = new FakeSpool();
  const flag = { on: true };
  const store = { active: true, broken: false, foreign: false };
  const meter = { count: 0 };
  const pricing = options.pricing ?? recordingPricing(steps, options.verdict ?? { ok: false });
  const placement = placementOf(steps, postgres);
  const guards = recordingGuards(steps, options);
  const intake = new IntakeService({
    pricing: guardedPricing(pricing, postgres),
    orders: claimingOrders(steps, postgres),
    guards,
    gate: options.gate ?? new DefaultSpamGate(),
    replay: NO_CACHE,
    meter: {
      increment: () => {
        meter.count += 1;
      },
    },
    placement,
    inflight: NO_TWIN,
  });
  const enabled = { enabled: () => Promise.resolve(flag.on) };
  const service = new IntakeSpoolService({ intake, pricing, guards, spool, flag: enabled });
  const replay = new IntakeSpoolReplayService({
    intake,
    pricing,
    placement,
    replay: NO_CACHE,
    spool,
    stores: {
      contextOf: () => {
        if (store.foreign) return Promise.reject(new SpoolScopeMismatchError());
        if (store.broken) return Promise.reject(new Error('lookup broke'));
        return Promise.resolve(store.active ? STORE_CONTEXT : null);
      },
    },
    logger: { warn: (message) => log.warnings.push(message), error: (message) => log.errors.push(message) },
    flow: { spoolReplayed: (outcome) => log.outcomes.push(outcome) },
  });
  return { steps, spool, postgres, flag, store, meter, intake, service, replay, log };
}

/** When every spooled test submit arrived, and who sent it. */
export const SPOOLED_AT = new Date('2026-11-28T12:00:00Z');
export const SPOOL_SIGNALS = { client: { ip: null, signer: 'kid-1' }, receivedAt: SPOOLED_AT };

/** A draft with its own token and device, as different buyers would send. */
export const aBuyerDraft = (index: number): PublicOrderDraft =>
  aDraft({ quoteToken: `v1.token-${String(index)}.signature`, deviceId: randomUUID() });

/**
 * A world where Postgres is down for every submit of `drafts` (verification already fails), which all land in the
 * spool; then Postgres is back.
 */
export async function spooledWorld(
  drafts: readonly PublicOrderDraft[],
  options: WorldOptions = {},
): Promise<SpoolWorld> {
  const world = spoolWorld({ verdict: { ok: true, token: aVerifiedToken() }, ...options });
  world.postgres.down.add('verify').add('transaction');
  for (const draft of drafts) await world.service.accept(A_CONTEXT, SPOOL_SCOPE, draft, SPOOL_SIGNALS);
  world.postgres.down.clear();
  return world;
}

/** How many orders the fake Postgres holds. */
export const ordersIn = (world: SpoolWorld): number =>
  [...world.postgres.claims.values()].filter((claim) => claim.kind === 'order').length;

/** A replay run with an hour to go. */
export const A_REPLAY_RUN = { deadline: new Date(Date.UTC(2100, 0, 1)), clock: () => new Date(Date.UTC(2026, 10, 29)) };
