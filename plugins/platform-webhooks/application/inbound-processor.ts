import { describeFailure, isLastAttempt, type JobAttempt, toBusinessId } from '@cod/shared';
import { INBOUND_LAST_ERROR_MAX_LENGTH } from '../domain/constants';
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
    if (!(await this.beginAttempt(data, key))) return;
    try {
      const prepared = await this.prepare(data, key);
      let isPending = false;
      await this.ports.scopes.transactional(businessId, async (scope) => {
        const row = await this.ports.store.lock(scope, key);
        if (row === null || isTerminalInbound(row.status)) return;
        if (row.payload === null) throw new InboundPayloadGoneError(row.id);
        const handler = this.registry.find(row.provider);
        if (handler === undefined) throw new Error(`no handler for provider ${row.provider}`);
        const status = await handler.process(recordOf(row, row.payload), scope);
        isPending = prepared === 'retry';
        if (isPending) return;
        await this.ports.store.finish(scope, key, { status, lastError: null }, new Date(this.environment.clock.now()));
      });
      // Thrown after the commit, so the queue runs the webhook again without undoing what was applied.
      if (isPending) throw new InboundPrepareIncompleteError(key.id);
    } catch (error) {
      await this.fail(error, data, key, job);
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

  /** Counts the attempt on its own commit; false when the row is already over. */
  private beginAttempt(data: InboundJobData, key: InboundWebhookKey): Promise<boolean> {
    return this.ports.scopes.plain(toBusinessId(data.businessId), async (scope) => {
      const row = await this.ports.store.find(scope, key);
      if (row === null) throw new InboundWebhookMissingError(key.id);
      if (isTerminalInbound(row.status)) return false;
      return (await this.ports.store.recordAttempt(scope, key, new Date(this.environment.clock.now()))) !== null;
    });
  }

  private async fail(error: unknown, data: InboundJobData, key: InboundWebhookKey, job: JobAttempt): Promise<void> {
    const text = describeFailure(error, INBOUND_LAST_ERROR_MAX_LENGTH);
    // The queue stores and logs what is thrown, so a retry gets the same message-free text the row keeps.
    if (!isLastAttempt(job)) throw new Error(text);
    await this.ports.scopes.plain(toBusinessId(data.businessId), (scope) =>
      this.ports.store.finish(
        scope,
        key,
        { status: 'failed', lastError: text },
        new Date(this.environment.clock.now()),
      ),
    );
    this.environment.logger.error(`Inbound webhook ${key.id} of business ${data.businessId} failed: ${text}`);
  }
}
