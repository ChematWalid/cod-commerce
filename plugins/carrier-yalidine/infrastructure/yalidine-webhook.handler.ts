import type { CarrierAccounts, CarrierWorkerScopes, ParcelTakeoverService } from '@cod/plugin-carriers';
import type {
  InboundWebhookHandler,
  InboundWebhookRecord,
  WebhookAccount,
  WebhookRequest,
} from '@cod/plugin-platform-webhooks';
import type { CarrierEventsService } from '@cod/plugin-tracking';
import type { TenantScope } from '@cod/shared';
import { WEBHOOK_SECRET_FIELD } from '../domain/form';
import { eventsOf, isSigned, SIGNATURE_HEADER, singleEventIdOf, subscriptionTokenOf } from '../domain/webhook';
import type { YalidineAdapter } from './yalidine.adapter';

/** What {@link YalidineWebhookHandler} works with. */
export interface YalidineWebhookPorts {
  readonly adapter: Pick<YalidineAdapter, 'system' | 'parseWebhook'>;
  readonly accounts: Pick<CarrierAccounts, 'byWebhookKey' | 'webhookSecret' | 'hasCredential'>;
  readonly scopes: Pick<CarrierWorkerScopes, 'of'>;
  readonly events: Pick<CarrierEventsService, 'apply'>;
  readonly takeover: Pick<ParcelTakeoverService, 'byNumbers'>;
}

/**
 * `POST /webhooks/<system>/<webhookKey>` of one company on the platform: the account is the key's, its own secret signs
 * the body, and tracking applies the events. An account without a secret takes no webhook.
 */
export class YalidineWebhookHandler implements InboundWebhookHandler {
  readonly provider: string;
  readonly persistedHeaders: readonly string[] = [];
  readonly subscriptionToken = subscriptionTokenOf;

  constructor(private readonly ports: YalidineWebhookPorts) {
    this.provider = ports.adapter.system;
  }

  /** A suspended business's account too: its parcels on the road keep moving. */
  resolveAccount(accountKey: string): Promise<WebhookAccount | null> {
    return this.ports.accounts.byWebhookKey(this.provider, accountKey);
  }

  async verify({ accountId, businessId }: WebhookAccount, { headers, rawBody }: WebhookRequest): Promise<boolean> {
    const scope = await this.ports.scopes.of(businessId);
    const secret = await this.ports.accounts.webhookSecret(scope, accountId, WEBHOOK_SECRET_FIELD);
    return secret !== null && isSigned(secret, rawBody, headers[SIGNATURE_HEADER]);
  }

  async hasSecret({ accountId, businessId }: WebhookAccount): Promise<boolean> {
    return this.ports.accounts.hasCredential(await this.ports.scopes.of(businessId), accountId, WEBHOOK_SECRET_FIELD);
  }

  eventKey(_account: WebhookAccount, { rawBody }: WebhookRequest): string | null {
    return singleEventIdOf(rawBody);
  }

  /** A number we do not know may be of a parcel whose create got no answer: the carrier is asked (issue 662). */
  async prepare(
    { accountId, payload, receivedAt }: InboundWebhookRecord,
    scope: TenantScope,
  ): Promise<'ready' | 'retry'> {
    // Only the numbers are read here, so the offset of the carrier's times does not matter.
    const trackingNumbers = eventsOf(payload, 'Z').events.map(({ trackingNumber }) => trackingNumber);
    const report = { trackingNumbers, reportedAt: receivedAt };
    return (await this.ports.takeover.byNumbers(scope, accountId, report)) === 'unanswered' ? 'retry' : 'ready';
  }

  async process({ accountId, payload }: InboundWebhookRecord, scope: TenantScope): Promise<'processed' | 'ignored'> {
    const events = this.ports.adapter.parseWebhook(undefined, { rawBody: payload });
    return (await this.ports.events.apply(scope, accountId, events)) > 0 ? 'processed' : 'ignored';
  }
}
