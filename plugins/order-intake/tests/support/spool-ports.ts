import { toBusinessId, toStoreId } from '@cod/shared';
import { QueryFailedError } from 'typeorm';
import { IntakeService } from '../../application/intake.service';
import { IntakeSpoolReplayService } from '../../application/intake-spool-replay.service';
import { IntakeSpoolService } from '../../application/intake-spool.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { IntakeClaim, TokenVerdict } from '../../domain/intake';
import type { CodOrderStore } from '../../domain/ports/cod-order-store.port';
import type { IntakeHoldStore } from '../../domain/ports/intake-hold-store.port';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import type { IntakeSpoolPort } from '../../domain/ports/intake-spool.port';
import { DefaultSpamGate } from '../../domain/spam-gate';
import { spoolEntryFromFields, spoolFieldsOf } from '../../domain/spool';
import {
  A_CONTEXT,
  type GuardFindings,
  recordingGuards,
  recordingPricing,
  recordingTransactionPorts,
  type StepLog,
} from './recording-ports';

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

/** An in-memory spool stream: entries kept as the codec writes them, ids in order, optionally failing every append. */
export class FakeSpool implements IntakeSpoolPort {
  readonly entries = new Map<string, string[]>();
  failAppend = false;
  private sequence = 0;

  append(entry: Parameters<IntakeSpoolPort['append']>[0]): Promise<void> {
    if (this.failAppend) return Promise.reject(new Error('Connection is closed.'));
    this.sequence += 1;
    this.entries.set(`1-${String(this.sequence)}`, spoolFieldsOf(entry));
    return Promise.resolve();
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

  remove(streamIds: readonly string[]): Promise<void> {
    for (const id of streamIds) this.entries.delete(id);
    return Promise.resolve();
  }

  length(): Promise<number> {
    return Promise.resolve(this.entries.size);
  }
}

/** The Postgres side of the world: committed claims by quote hash, and the steps that fail while it is down. */
export class FakePostgres {
  readonly claims = new Map<string, IntakeClaim>();
  readonly down = new Set<PostgresStep>();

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
      return Promise.resolve(postgres.claims.get(quoteHash) ?? null);
    },
    insertOrder: (_ctx, { order }) => {
      steps.push('insertCodOrder');
      const id = `51000000000000${String(postgres.claims.size + 1).padStart(5, '0')}`;
      postgres.claims.set(order.quoteHash, {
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
    insert: (_ctx, hold) => {
      steps.push(`insertHold:${hold.reasons.join(',')}`);
      const id = `52000000000000${String(postgres.claims.size + 1).padStart(5, '0')}`;
      const answer = { id, ...hold.answer };
      postgres.claims.set(hold.quoteHash, {
        kind: 'hold',
        id,
        deviceId: hold.deviceId,
        createdAt: hold.createdAt,
        answer,
      });
      return Promise.resolve(id);
    },
    delete: () => Promise.resolve(),
  };
}

/** What a world varies: the token verdict, the screening's findings and the fresh quotes. */
export interface WorldOptions extends GuardFindings {
  readonly verdict?: TokenVerdict;
  readonly pricing?: ReturnType<typeof recordingPricing>;
}

/** The spool, its replay and the intake under them, over recording fakes and one fake Postgres. */
export interface SpoolWorld {
  readonly steps: StepLog;
  readonly spool: FakeSpool;
  readonly postgres: FakePostgres;
  readonly flag: { on: boolean };
  readonly service: IntakeSpoolService;
  readonly replay: IntakeSpoolReplayService;
  readonly errors: string[];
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
  const errors: string[] = [];
  const postgres = new FakePostgres();
  const spool = new FakeSpool();
  const flag = { on: true };
  const pricing = options.pricing ?? recordingPricing(steps, options.verdict ?? { ok: false });
  const placement = placementOf(steps, postgres);
  const intake = new IntakeService({
    pricing: guardedPricing(pricing, postgres),
    orders: claimingOrders(steps, postgres),
    guards: recordingGuards(steps, options),
    gate: new DefaultSpamGate(),
    replay: NO_CACHE,
    meter: { increment: () => undefined },
    placement,
  });
  const service = new IntakeSpoolService({ intake, pricing, spool, flag: { enabled: () => Promise.resolve(flag.on) } });
  const replay = new IntakeSpoolReplayService({
    intake,
    pricing,
    placement,
    replay: NO_CACHE,
    spool,
    stores: { contextOf: () => Promise.resolve(A_CONTEXT) },
    logger: { error: (message) => errors.push(message) },
  });
  return { steps, spool, postgres, flag, service, replay, errors };
}

/** A replay run with an hour to go. */
export const A_REPLAY_RUN = { deadline: new Date(Date.UTC(2100, 0, 1)), clock: () => new Date(Date.UTC(2026, 10, 29)) };
