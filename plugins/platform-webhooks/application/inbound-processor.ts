import { describeFailure, isLastAttempt, type JobAttempt, type TenantScope, toBusinessId } from '@cod/shared';
import { INBOUND_LAST_ERROR_MAX_LENGTH, type ProcessResult } from '../domain/constants';
import { InboundPayloadGoneError, InboundPrepareIncompleteError, InboundWebhookMissingError } from '../domain/errors';
import { type InboundJobData, type InboundWebhookRecord, isTerminalInbound } from '../domain/inbound-webhook-handler';
import type { InboundWebhookHandlerRegistry } from './handler-registry';
import type { InboundEnvironment, InboundPorts, InboundWebhookKey, InboundWebhookRow } from './ports';

const recordOf = (row: InboundWebhookRow, payload: Buffer): InboundWebhookRecord => ({
  id: row.id,
  receivedAt: row.receivedAt,
  provider: row.provider,
  accountId: row.accountId,
  eventKey: row.eventKey,
  businessId: row.businessId,
  storeId: row.storeId,
  headers: row.headers,
  payload,
});

/**
 * Runs a stored webhook through its provider's handler. The attempt is counted on its own commit, so a failure never
 * loses it; the handler and the `processed` update run in one transaction, so its database effects happen exactly
 * once and a rerun of a finished row does nothing. A failure retries until the last attempt, which ends `failed`.
 */
export class InboundProcessor {
  constructor(
    private readonly ports: InboundPorts,
    private readonly registry: InboundWebhookHandlerRegistry,
    private readonly environment: InboundEnvironment,
  ) {}

  /** The processor of the `inbound-webhooks` queue. */
  async run(data: InboundJobData, job: JobAttempt): Promise<void> {
    const businessId = toBusinessId(data.businessId);
    const key: InboundWebhookKey = { id: data.inboundId, receivedAt: new Date(data.receivedAt) };
    const provider = await this.beginAttempt(data, key);
    if (provider === null) return;
    try {
      const prepared = await this.prepare(data, key);
      const status = await this.environment.meter.processing(provider, () =>
        this.ports.scopes.transactional(businessId, (scope) => this.handle(scope, key, prepared)),
      );
      // Thrown after the commit, so the queue runs the webhook again without undoing what was applied.
      if (status === 'pending') throw new InboundPrepareIncompleteError(key.id);
      if (status !== null) this.count(provider, status, key);
    } catch (error) {
      if (!isLastAttempt(job)) this.count(provider, 'retry', key);
      if (await this.fail(error, data, key, job)) this.count(provider, 'failed', key);
    }
  }

  /** The handler's work outside a transaction, when it has any. */
  private prepare(data: InboundJobData, key: InboundWebhookKey): Promise<'ready' | 'retry' | undefined> {
    return this.ports.scopes.plain(toBusinessId(data.businessId), async (scope) => {
      const row = await this.ports.store.find(scope, key);
      if (row?.payload == null) return undefined;
      return this.registry.find(row.provider)?.prepare?.(recordOf(row, row.payload), scope);
    });
  }

  /**
   * Runs the handler and ends the row in the transaction of `scope`; null when the row is already over, `pending` when
   * the webhook is to run again.
   */
  private async handle(
    scope: TenantScope,
    key: InboundWebhookKey,
    prepared: 'ready' | 'retry' | undefined,
  ): Promise<'processed' | 'ignored' | 'pending' | null> {
    const row = await this.ports.store.lock(scope, key);
    if (row === null || isTerminalInbound(row.status)) return null;
    if (row.payload === null) throw new InboundPayloadGoneError(row.id);
    const handler = this.registry.find(row.provider);
    if (handler === undefined) throw new Error(`no handler for provider ${row.provider}`);
    const status = await handler.process(recordOf(row, row.payload), scope);
    if (prepared === 'retry') return 'pending';
    await this.ports.store.finish(scope, key, { status, lastError: null }, new Date(this.environment.clock.now()));
    return status;
  }

  private count(provider: string, result: ProcessResult, key: InboundWebhookKey): void {
    this.environment.meter.ended(provider, result, this.environment.clock.now() - key.receivedAt.getTime());
  }

  /** Counts the attempt on its own commit and returns the row's provider; null when the row is already over. */
  private beginAttempt(data: InboundJobData, key: InboundWebhookKey): Promise<string | null> {
    return this.ports.scopes.plain(toBusinessId(data.businessId), async (scope) => {
      const row = await this.ports.store.find(scope, key);
      if (row === null) throw new InboundWebhookMissingError(key.id);
      if (isTerminalInbound(row.status)) return null;
      const attempts = await this.ports.store.recordAttempt(scope, key, new Date(this.environment.clock.now()));
      return attempts === null ? null : row.provider;
    });
  }

  /** Ends the row after the last attempt, false when it was over already; before it, throws so that the queue tries again. */
  private async fail(error: unknown, data: InboundJobData, key: InboundWebhookKey, job: JobAttempt): Promise<boolean> {
    const text = describeFailure(error, INBOUND_LAST_ERROR_MAX_LENGTH);
    // The queue stores and logs what is thrown, so a retry gets the same message-free text the row keeps.
    if (!isLastAttempt(job)) throw new Error(text);
    const ended = await this.ports.scopes.plain(toBusinessId(data.businessId), (scope) =>
      this.ports.store.finish(
        scope,
        key,
        { status: 'failed', lastError: text },
        new Date(this.environment.clock.now()),
      ),
    );
    if (!ended) return false;
    this.environment.logger.error(`Inbound webhook ${key.id} of business ${data.businessId} failed: ${text}`);
    return true;
  }
}
