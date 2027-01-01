import { AuthPlugin } from '@cod/plugin-auth';
import {
  JOB_PRESENCE,
  type JobPresence,
  type JobPresencePort,
  JobReconciler,
  PlatformQueues,
} from '@cod/plugin-platform-jobs';
import { parseKekRing, PlatformSecretsPlugin } from '@cod/plugin-platform-secrets';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TeamPlugin } from '@cod/plugin-team';
import {
  CARRIER_ROUTES,
  DISPATCH_ROUTES,
  type DispatchBatchResult,
  dispatchBatchResultSchema,
  type DispatchFailure,
  dispatchStartResultSchema,
} from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { Inject } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { afterEach, beforeAll, vi } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { orderDispatchKit } from '../../../order-ops/tests/integration/order-dispatch-kit';
import { orderActionsSuite } from '../../../order-ops/tests/integration/order-actions-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { signInFromFreshAddresses, TEST_CLIENT_IP_HEADER } from '../../../team/tests/integration/fresh-sign-in-address';
import { authTestOptions, TEST_DASHBOARD_URL } from '../../../team/tests/integration/team-kit';
import { RunDispatchService } from '../../application/run-dispatch.service';
import type { DispatchJob } from '../../domain/ports/dispatch-job.port';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar, CarriersPlugin } from '../../index';
import { dispatchJobOf } from '../../infrastructure/dispatch.queue';
import { DISPATCH_FAKES, type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { carriersKit, pathOf, TEST_KEKS } from './carriers-kit';
import { TOKEN_ONE, TOKEN_TWO } from './endpoint-registry';
import { insertParcel } from './parcel-seed';

/** The three carriers of every dispatch test: one that finds a parcel, one that dedupes, one that can do neither. */
export const fakes: Readonly<Record<DispatchFake, DispatchingCarrier>> = {
  finds: new DispatchingCarrier('finds', { notFoundIsProof: 'every-parcel' }),
  idempotent: new DispatchingCarrier('idempotent'),
  neither: new DispatchingCarrier('neither'),
};

@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin] })
class DispatchFakesPlugin {
  constructor(@Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar) {}

  onModuleInit(): void {
    for (const fake of Object.values(fakes)) this.registrar.register(fake);
  }
}

/** The intake's real server with carriers after order-ops, so a dispatch moves a buyer's real placed order. */
export const dispatchSuite = (
  snowflakeWorkerId: number,
  // Plugins after carriers and their partitioned tables: what tracking (P5.S2) adds to the same world.
  more: Partial<
    Pick<Parameters<typeof orderActionsSuite>[2] & object, 'after' | 'partitionedSchemas' | 'statementsBeforeStores'>
  > = {},
): IntakeSuite => {
  const suite = orderActionsSuite(snowflakeWorkerId, `test-dispatch-${String(snowflakeWorkerId)}`, {
    plugins: [
      RbacPlugin,
      AuthPlugin.init(authTestOptions()),
      PlatformSecretsPlugin.init({ kekRing: parseKekRing(TEST_KEKS, 'k1') }),
    ],
    after: [
      TeamPlugin.init({ dashboardUrl: TEST_DASHBOARD_URL }),
      CarriersPlugin,
      DispatchFakesPlugin,
      ...(more.after ?? []),
    ],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA, ...(more.partitionedSchemas ?? [])],
    statementsBeforeStores: more.statementsBeforeStores ?? [],
    clientIpHeader: TEST_CLIENT_IP_HEADER,
  });
  signInFromFreshAddresses(suite.environment.adminClient);
  return suite;
};

/** A job the kit kept off the queue. */
export interface HeldJob extends DispatchJob {
  readonly delayMs?: number;
}

/** A confirmed order and what a dispatch needs to name it. */
export interface ConfirmedOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly storeId: string;
}

/**
 * Orders, accounts, planted parcels and jobs run by hand. No dispatch job runs by itself: they are held in `jobs`, so
 * each test decides when an attempt starts, and how often. A test that edits its orders too passes the kit it uses.
 */
export function dispatchKit(suite: IntakeSuite, orders: ReturnType<typeof orderEditKit> = orderEditKit(suite)) {
  const fulfilments = orderDispatchKit(suite, orders);
  const jobs: HeldJob[] = [];
  /** Set `live` to let dispatch jobs through to the real queue and its registered processor. */
  const queue = { live: false };
  let carriers: ReturnType<typeof carriersKit> | undefined;
  const api = () => (carriers ??= carriersKit(suite.app, suite.environment.adminClient));

  beforeAll(() => {
    const queues = suite.app.get(PlatformQueues);
    const add = queues.add.bind(queues);
    vi.spyOn(queues, 'add').mockImplementation((name, data) => {
      if (name !== 'dispatch' || queue.live) return add(name, data);
      jobs.push(data as unknown as HeldJob);
      return Promise.resolve();
    });
  });

  // A test that fails while the queue is live must not send the next tests' jobs to it.
  afterEach(() => {
    queue.live = false;
  });

  /** A new account of the fake, whose owner stays signed in; its own rate bucket and breaker. */
  const account = async (kind: DispatchFake, extra: object = {}, business: BusinessFixture = suite.fixtures.a) => {
    await api().asOwner(business);
    const fields = { token: TOKEN_ONE, baseUrl: 'https://api.example.dz' };
    const flags = { autoValidate: false, writeOpeningNote: false, openingAllowed: true };
    return (await api().connect({ system: DISPATCH_FAKES[kind], ...flags, fields, ...extra })).id;
  };

  const confirmed = (store: StoreFixture = suite.fixtures.a.stores[0], quantity = 1): Promise<ConfirmedOrder> =>
    fulfilments.confirmed(store, quantity);

  /** A parcel waiting for its first job, as a dispatch request leaves it. */
  const parcel = async (order: ConfirmedOrder, carrierAccountId: string): Promise<string> => {
    const { codOrderId, orderId, storeId } = order;
    const draft = { codOrderId, orderId, storeId, carrierAccountId, batchId: '9', reference: `ref-${codOrderId}` };
    return insertParcel(suite.app, await api().scopeOf(suite.fixtures.a), draft);
  };

  /** A job of the parcel, whatever the time. */
  const runNow = async (parcelId: string, business: BusinessFixture = suite.fixtures.a): Promise<void> =>
    suite.app.get(RunDispatchService).run(await api().scopeOf(business), dispatchJobOf(business.businessId, parcelId));

  /** The parcel's own next job: one put off runs as if its wait were over. A running job's lease ends with `nextAttemptAt`. */
  const run = async (parcelId: string, business?: BusinessFixture): Promise<void> => {
    await api().sql(`UPDATE parcel SET "claimedUntil" = NULL WHERE id = $1 AND "claimedUntil" < "nextAttemptAt"`, [
      parcelId,
    ]);
    await runNow(parcelId, business);
  };

  const rowOf = async (parcelId: string): Promise<Record<string, unknown>> =>
    (await api().sql('SELECT * FROM parcel WHERE id = $1', [parcelId]))[0] ?? {};

  const eventsOf = ({ codOrderId }: ConfirmedOrder) =>
    api().sql<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM outbox_event WHERE topic = 'order.dispatched' AND "aggregateId" = $1`,
      [codOrderId],
    );

  /** Makes the last create old enough for the carrier's "none" to be believed. */
  const passGrace = (parcelId: string) =>
    api().sql(`UPDATE parcel SET "callStartedAt" = "callStartedAt" - interval '1 hour' WHERE id = $1`, [parcelId]);

  /** Types the account's token again, as its signed-in owner: from here on it is another login. */
  const changeLogin = async (accountId: string): Promise<void> => {
    const path = pathOf(CARRIER_ROUTES.account, accountId);
    const answer = await api().rest('PATCH', path, { fields: { token: TOKEN_TWO } });
    if (answer.status !== 200) throw new Error(`the edit answered ${String(answer.status)}: ${answer.text}`);
  };

  /** An hour goes by after a job died: its lease ran out and the reconciler looks at the parcel. */
  const expire = (parcelId: string) =>
    api().sql(
      `UPDATE parcel SET "claimedUntil" = "claimedUntil" - interval '1 hour', "stateAt" = "stateAt" - interval '1 hour',
         "nextAttemptAt" = "nextAttemptAt" - interval '1 hour', "callStartedAt" = "callStartedAt" - interval '1 hour'
       WHERE id = $1`,
      [parcelId],
    );

  const waited = (parcelId: string, minutes: number) =>
    api().sql(
      `UPDATE parcel SET "stateAt" = "stateAt" - $2::int * interval '1 minute',
         "callStartedAt" = "callStartedAt" - $2::int * interval '1 minute' WHERE id = $1`,
      [parcelId, minutes],
    );

  /** One run of the platform's reconciler, BullMQ knowing `presence` of every job; answers the parcels it queued again. */
  const reconcile = async (presence: JobPresence = 'missing'): Promise<string[]> => {
    jobs.length = 0;
    const port = suite.app.get<JobPresencePort>(JOB_PRESENCE);
    vi.spyOn(port, 'stateOf').mockResolvedValue(presence);
    vi.spyOn(port, 'remove').mockResolvedValue();
    await suite.app.get(JobReconciler).reconcile(new Date());
    return jobs.map((job) => job.parcelId);
  };

  /** The order's variant's stock, `cod_order` row, fulfilments and stock ledger. */
  const stockIn = (store: StoreFixture = suite.fixtures.a.stores[0]): Promise<{ onHand: number; allocated: number }> =>
    orders.stockOf(orders.variantOf(store));
  const orderRowOf = ({ codOrderId }: ConfirmedOrder): Promise<Record<string, unknown>> => orders.rowOf(codOrderId);
  const fulfilmentsOf = ({ orderId }: ConfirmedOrder): Promise<{ id: string; state: string; units: number }[]> =>
    fulfilments.fulfilmentsOf(orderId);
  const movementsOf = ({ orderId }: ConfirmedOrder): Promise<{ type: string; quantity: number }[]> =>
    fulfilments.movementsOf(orderId);

  const variantId = (store: StoreFixture = suite.fixtures.a.stores[0]): string => orders.variantOf(store);

  const choose = (codOrderId: string, carrierAccountId: string) =>
    api().sql('UPDATE cod_order SET "carrierAccountId" = $2 WHERE id = $1', [codOrderId, carrierAccountId]);

  /** A dispatch request as the signed-in member; its parcels' jobs are the ones in `jobs` afterwards. */
  const dispatch = async (body: object): Promise<{ batchId: string; failures: readonly DispatchFailure[] }> => {
    jobs.length = 0;
    const answer = await api().rest('POST', DISPATCH_ROUTES.dispatch, body);
    if (answer.status !== 202) throw new Error(`dispatch answered ${String(answer.status)}: ${answer.text}`);
    const { dispatchBatchId, preflightFailures } = dispatchStartResultSchema.parse(answer.body);
    return { batchId: dispatchBatchId, failures: preflightFailures };
  };

  const batch = async (batchId: string): Promise<DispatchBatchResult> =>
    dispatchBatchResultSchema.parse((await api().rest('GET', `${DISPATCH_ROUTES.dispatch}/${batchId}`)).body);

  return {
    api,
    queue,
    variantId,
    choose,
    dispatch,
    batch,
    jobs,
    account,
    confirmed,
    parcel,
    run,
    runNow,
    rowOf,
    eventsOf,
    expire,
    waited,
    passGrace,
    changeLogin,
    reconcile,
    stockIn,
    orderRowOf,
    fulfilmentsOf,
    movementsOf,
  };
}
