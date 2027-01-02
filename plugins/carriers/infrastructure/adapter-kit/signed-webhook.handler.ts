import type {
  InboundWebhookHandler,
  InboundWebhookRecord,
  WebhookAccount,
  WebhookRequest,
} from '@cod/plugin-platform-webhooks';
import type { CarrierAdapter, ParcelStatusEvent, TenantScope } from '@cod/shared';
import type { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import type { CarrierAccounts } from '../carrier-accounts';
import type { CarrierWorkerScopes } from '../worker-scopes';

/** How one carrier signs, names and describes its webhooks. */
export interface CarrierWebhookFormat {
  /** The key of the credential that signs them; an account without it takes no webhook. */
  readonly secretField: string;
  /** Whether `request` is signed with `secret`, compared in constant time; never throws. */
  isSigned(secret: string, request: WebhookRequest): boolean;
  /** The carrier's own id of the webhook, or null when it is known by its whole body. */
  eventKeyOf(request: WebhookRequest): string | null;
  /** The parcel events of a verified body. */
  eventsOf(rawBody: Uint8Array): readonly ParcelStatusEvent[];
  /** The tracking numbers a verified body names, with no signal of its own: `eventsOf` reports what is unreadable. */
  trackingNumbersOf(rawBody: Uint8Array): readonly string[];
  readonly subscriptionToken?: InboundWebhookHandler['subscriptionToken'];
}

/** What {@link SignedWebhookHandler} works with. */
export interface SignedWebhookPorts {
  readonly adapter: Pick<CarrierAdapter, 'system'>;
  readonly accounts: Pick<CarrierAccounts, 'byWebhookKey' | 'webhookSecret' | 'hasCredential' | 'heardFrom'>;
  readonly scopes: Pick<CarrierWorkerScopes, 'of'>;
  /** Tracking's `CarrierEventsService`. */
  readonly events: {
    apply(scope: TenantScope, carrierAccountId: string, events: readonly ParcelStatusEvent[]): Promise<number>;
  };
  readonly takeover: Pick<ParcelTakeoverService, 'byNumbers'>;
}

/**
 * `POST /webhooks/<system>/<webhookKey>` of one carrier system: the account is the key's, its own secret signs the
 * body, and tracking applies the events.
 */
export class SignedWebhookHandler implements InboundWebhookHandler {
  readonly provider: string;
  readonly persistedHeaders: readonly string[] = [];
  readonly subscriptionToken?: InboundWebhookHandler['subscriptionToken'];

  constructor(
    private readonly format: CarrierWebhookFormat,
    private readonly ports: SignedWebhookPorts,
  ) {
    this.provider = ports.adapter.system;
    if (format.subscriptionToken !== undefined) this.subscriptionToken = format.subscriptionToken;
  }

  /** A suspended business's account too: its parcels on the road keep moving. */
  resolveAccount(accountKey: string): Promise<WebhookAccount | null> {
    return this.ports.accounts.byWebhookKey(this.provider, accountKey);
  }

  async verify({ accountId, businessId }: WebhookAccount, request: WebhookRequest): Promise<boolean> {
    const scope = await this.ports.scopes.of(businessId);
    const secret = await this.ports.accounts.webhookSecret(scope, accountId, this.format.secretField);
    return secret !== null && this.format.isSigned(secret, request);
  }

  async hasSecret({ accountId, businessId }: WebhookAccount): Promise<boolean> {
    return this.ports.accounts.hasCredential(
      await this.ports.scopes.of(businessId),
      accountId,
      this.format.secretField,
    );
  }

  eventKey(_account: WebhookAccount, request: WebhookRequest): string | null {
    return this.format.eventKeyOf(request);
  }

  /** A number we do not know may be of a parcel whose create got no answer: the carrier is asked (issue 662). */
  async prepare(
    { accountId, payload, receivedAt }: InboundWebhookRecord,
    scope: TenantScope,
  ): Promise<'ready' | 'retry'> {
    await this.ports.accounts.heardFrom(scope, accountId, receivedAt);
    const report = { trackingNumbers: this.format.trackingNumbersOf(payload), reportedAt: receivedAt };
    return (await this.ports.takeover.byNumbers(scope, accountId, report)) === 'unanswered' ? 'retry' : 'ready';
  }

  async process({ accountId, payload }: InboundWebhookRecord, scope: TenantScope): Promise<'processed' | 'ignored'> {
    const events = this.format.eventsOf(payload);
    return (await this.ports.events.apply(scope, accountId, events)) > 0 ? 'processed' : 'ignored';
  }
}
