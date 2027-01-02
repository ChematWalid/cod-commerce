import type { BusinessId, JobAttempt, OutboxPayload, QueueName, TenantScope } from '@cod/shared';
import type { DELIVERY_RESULTS } from '../domain/constants';
import type { DeliveryStatus } from '../domain/delivery-status';
import type {
  OutboxDeliveryJobData,
  OutboxDeliveryKey,
  OutboxDeliveryRecord,
  OutboxEventKey,
  OutboxEventRecord,
  OutboxRelayJobData,
} from '../domain/outbox-event';

/** A row `add` inserts. */
export interface NewOutboxEvent extends OutboxEventKey {
  readonly storeId: string | null;
  readonly topic: string;
  readonly aggregateId: string | null;
  readonly payload: OutboxPayload;
  readonly dedupeKey: string | null;
}

/** A delivery the relay inserts. */
export interface NewOutboxDelivery extends OutboxDeliveryKey {
  readonly at: Date;
}

/** The outbox tables, always under a tenant scope (ADR 0002). Adapters are the only code that touches TypeORM. */
export interface OutboxStorePort {
  /** @throws OutboxTransactionRequiredError when the scope carries no active transaction. */
  insertEvent(scope: TenantScope, row: NewOutboxEvent): Promise<void>;
  /** Reads the event and locks its row until the transaction ends. Needs a transaction. */
  lockEvent(scope: TenantScope, key: OutboxEventKey): Promise<OutboxEventRecord | null>;
  findEvent(scope: TenantScope, key: OutboxEventKey): Promise<OutboxEventRecord | null>;
  markRelayed(scope: TenantScope, key: OutboxEventKey, at: Date): Promise<void>;
  insertDeliveries(scope: TenantScope, rows: readonly NewOutboxDelivery[]): Promise<void>;
  /** The consumers of the event whose delivery is still `pending`. */
  pendingConsumers(scope: TenantScope, key: OutboxEventKey): Promise<string[]>;
  /** Marks a `pending` delivery `enqueued`; one in any other status is left alone. */
  markEnqueued(scope: TenantScope, key: OutboxDeliveryKey, at: Date): Promise<void>;
  findDelivery(scope: TenantScope, key: OutboxDeliveryKey): Promise<OutboxDeliveryRecord | null>;
  /** Reads the delivery and locks its row until the transaction ends. Needs a transaction. */
  lockDelivery(scope: TenantScope, key: OutboxDeliveryKey): Promise<OutboxDeliveryRecord | null>;
  /** Adds one to `attempts` of a delivery that is not terminal and returns the new count, or null when it is. */
  recordAttempt(scope: TenantScope, key: OutboxDeliveryKey, at: Date): Promise<number | null>;
  /** Moves `enqueuedAt` of a `pending` or `enqueued` delivery to `at` and marks it `enqueued`: its job was added again. */
  markReenqueued(scope: TenantScope, key: OutboxDeliveryKey, at: Date): Promise<void>;
  /**
   * Ends a delivery that is not terminal; false when it had ended already, or was written at or after `untouchedSince`.
   * `lastError` is already truncated and free of the payload.
   */
  finishDelivery(
    scope: TenantScope,
    key: OutboxDeliveryKey,
    outcome: {
      readonly status: Extract<DeliveryStatus, 'done' | 'failed' | 'parked'>;
      readonly lastError: string | null;
      readonly untouchedSince?: Date;
    },
    at: Date,
  ): Promise<boolean>;
  reopenFailed(
    scope: TenantScope,
    delivery: Omit<OutboxDeliveryKey, 'createdAt'>,
    times: { readonly since: Date; readonly at: Date },
  ): Promise<boolean>;
}

/** Runs work for one business, with or without a transaction. The scope carries whichever it opened. */
export interface OutboxScopesPort {
  /** One transaction: it commits when `work` returns and rolls back when it throws. */
  transactional<T>(businessId: BusinessId, work: (scope: TenantScope) => Promise<T>): Promise<T>;
  /** No transaction: each store call commits on its own. */
  plain<T>(businessId: BusinessId, work: (scope: TenantScope) => Promise<T>): Promise<T>;
}

/** Announces committed work to the relay; the adapter delivers the announcement only after commit. */
export interface OutboxAnnouncerPort {
  announce(scope: TenantScope, events: readonly { id: string; createdAt: string }[]): Promise<void>;
}

/** The job queues of the outbox. */
export interface OutboxQueuesPort {
  enqueueRelay(data: OutboxRelayJobData): Promise<void>;
  enqueueDelivery(queue: QueueName, data: OutboxDeliveryJobData): Promise<void>;
  /** Creates `queue` with one processor. Only during `onModuleInit`. */
  defineDeliveryQueue(queue: QueueName, process: (data: OutboxDeliveryJobData, job: JobAttempt) => Promise<void>): void;
}

/** Where the outbox says what needs a person's eye. */
export interface OutboxLogger {
  error(message: string): void;
  warn(message: string): void;
}

/** Makes the ids of new events (snowflakes). */
export interface OutboxIdSource {
  next(): string;
}

/** Time, so tests can set it. */
export interface OutboxClock {
  now(): number;
}

/** The adapters the relay and the delivery wrapper work through. */
export interface OutboxPorts {
  readonly store: OutboxStorePort;
  readonly scopes: OutboxScopesPort;
  readonly queues: OutboxQueuesPort;
}

/** What those services need of their surroundings. */
export interface OutboxEnvironment {
  readonly logger: OutboxLogger;
  readonly clock: OutboxClock;
  /** Counts each delivery's end (S7); absent where nothing reads the count. */
  readonly meter?: OutboxDeliveryMeter;
}

/** How a delivery ended: handled, out of attempts, or parked by its consumer. */
export type DeliveryResult = (typeof DELIVERY_RESULTS)[number];

/** Counts delivery ends by consumer and result. */
export interface OutboxDeliveryMeter {
  /** One delivery of `consumer` ended as `result`. */
  delivered(consumer: string, result: DeliveryResult): void;
  /**
   * Starts every `consumer` × result series at 0. A counter series that first appears at 1 has no `increase()`, so
   * the first parked delivery would never fire its alert.
   */
  seed(consumers: readonly string[]): void;
  /** The time, the lag behind the event and the attempts of one delivery that ended `ok`. */
  handled(consumer: string, run: HandledDelivery): void;
  /** One event of `topic` was written; counted at the write, so a rolled-back one counts too. */
  written(topic: string): void;
  /** The sweeper queued the relay of `count` events the after-commit enqueue had missed. */
  requeued(count: number): void;
}

/** What a handled delivery took. */
export interface HandledDelivery {
  readonly seconds: number;
  readonly lagSeconds: number;
  readonly attempts: number;
}

/** A pending event as the sweeper sees it: a key and its business, nothing of the payload. */
export interface PendingEventRow {
  readonly id: string;
  readonly createdAt: Date;
  readonly businessId: string;
}

/** An open delivery as the reconciler sees it. */
export interface DueDeliveryRow {
  readonly createdAt: Date;
  readonly outboxId: string;
  readonly consumer: string;
  readonly businessId: string;
  readonly attempts: number;
  readonly stuckSince: Date;
  readonly nextAttemptAt: Date | null;
}

/** An open delivery whose consumer no longer exists. */
export type RemovedConsumerDelivery = OutboxDeliveryKey & { readonly businessId: string };

/** Which of them: those of none of `known`, last written before `untouchedSince`, that sort after `after`. */
export interface RemovedConsumerQuery {
  readonly known: readonly string[];
  readonly untouchedSince: Date;
  readonly limit: number;
  readonly after?: OutboxDeliveryKey | undefined;
}

/** How many events wait to be relayed, and since when. */
export interface PendingSummary {
  readonly pending: number;
  readonly oldest: Date | null;
}

/** The platform's view across businesses of what is still open: ids, businesses, statuses and times only. */
export interface OutboxDueScanPort {
  /**
   * Runs `work` on the next batch of `pending` events created in `[from, to)` after `after` (oldest first), holding
   * their row locks until `work` returns, and skipping rows another sweeper holds. Returns the batch.
   */
  sweepBatch(
    range: { readonly from: Date; readonly to: Date },
    after: PendingEventRow | null,
    limit: number,
    work: (rows: readonly PendingEventRow[]) => Promise<void>,
  ): Promise<readonly PendingEventRow[]>;
  /**
   * `pending` and `enqueued` deliveries last touched at or before `touchedBefore`, oldest first; with `after`, only
   * those that sort after that row (keyset on touched time, `createdAt`, `outboxId`).
   */
  dueDeliveries(
    since: Date,
    touchedBefore: Date,
    limit: number,
    after?: DueDeliveryRow,
  ): Promise<readonly DueDeliveryRow[]>;
  removedConsumerDeliveries(query: RemovedConsumerQuery): Promise<readonly RemovedConsumerDelivery[]>;
  /** Every pending event of every business. */
  pendingSummary(): Promise<PendingSummary>;
  /** The retained deliveries of every business that ended `parked` or `failed`. */
  deadSummary(): Promise<{ readonly parked: number; readonly failed: number }>;
}

/**
 * What the sweeper needs of BullMQ's job presence (D130): a settled relay job it still keeps is removed before the
 * same id is added again. The platform-jobs presence adapter fits it; application code may not import that entry (D121).
 */
export interface RelayJobPresencePort {
  stateOf(queue: QueueName, jobId: string): Promise<'missing' | 'live' | 'delayed' | 'failed' | 'completed'>;
  remove(queue: QueueName, jobId: string): Promise<void>;
}
