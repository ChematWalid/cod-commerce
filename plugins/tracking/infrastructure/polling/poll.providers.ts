import { CarrierAccounts, CarrierWorkerScopes, ParcelRepository } from '@cod/plugin-carriers';
import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { CarrierEventsService } from '../../application/carrier-events.service';
import { PollAccountService } from '../../application/poll-account.service';
import { PollTickService } from '../../application/poll-tick.service';
import { POLL_CLAIM_MS } from '../../domain/poll-schedule';
import { scopedTransactions } from '../apply-parcel-event.providers';
import { CarrierStatusSource } from './carrier-status-source';
import { CARRIER_POLLING_QUEUE, CarrierPollQueue, type PollJob } from './poll.queue';
import { pollSignals } from './poll.signals';

/** Starts the worker side of `carrier-polling`. */
@Injectable()
export class PollRegistration implements OnModuleInit {
  constructor(
    private readonly queues: PlatformQueues,
    private readonly scopes: CarrierWorkerScopes,
    private readonly polls: PollAccountService<never>,
  ) {}

  onModuleInit(): void {
    this.queues.define<PollJob>(CARRIER_POLLING_QUEUE, async ({ accountId, businessId, system, tick }) => {
      // After a stopped worker, the newer ticks do the work of the old ones; all of them would drain the account's rate.
      if (Date.now() - tick > POLL_CLAIM_MS) return;
      const account = { accountId, businessId: toBusinessId(businessId), system };
      await this.polls.run(await this.scopes.of(account.businessId), account);
    });
  }
}

/** Polling: the tick that starts it and the job of one account. */
export const POLL_PROVIDERS: Provider[] = [
  CarrierStatusSource,
  CarrierPollQueue,
  {
    provide: PollTickService,
    useFactory: (accounts: CarrierAccounts, queue: CarrierPollQueue) => new PollTickService({ accounts, queue }),
    inject: [CarrierAccounts, CarrierPollQueue],
  },
  {
    provide: PollAccountService,
    useFactory: (
      transactions: TenantTransaction,
      parcels: ParcelRepository,
      carrier: CarrierStatusSource,
      events: CarrierEventsService,
    ) =>
      new PollAccountService({
        transactions: scopedTransactions(transactions),
        parcels,
        carrier,
        events,
        signals: pollSignals,
        now: () => new Date(),
        random: Math.random,
      }),
    inject: [TenantTransaction, ParcelRepository, CarrierStatusSource, CarrierEventsService],
  },
  PollRegistration,
];
