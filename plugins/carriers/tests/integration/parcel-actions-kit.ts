import {
  CarrierAuthError,
  type CarrierCall,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  type ParcelActionKind,
  type ParcelRef,
  type ParcelStatusEvent,
  type TenantScope,
} from '@cod/shared';
import { type BusinessFixture, carrierMockServer, type CarrierMockServer, carrierTestCall } from '@cod/testing';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import type { ParcelActionJob } from '../../domain/ports/parcel-action.port';
import {
  type ParcelActionAnswer,
  type ParcelActionEnd,
  ParcelActionHandlers,
  ParcelActions,
  ParcelRepository,
} from '../../index';
import { TenantScopedTransactions } from '../../infrastructure/tenant-scoped-transactions';
import { type dispatchKit, fakes } from './dispatch-kit';
import { parcelActionRunner } from './parcel-action-runner';
import { insertParcel } from './parcel-seed';

const HTTP = { ok: 200, unauthorized: 401, tooMany: 429, serverError: 500 } as const;
/** How long the adapter waits for a carrier that hangs. */
const ANSWER_MS = 300;

/** Asks the mock carrier as a real adapter would, the account's token in a header. */
async function ask(server: CarrierMockServer, path: string, token: string, call: CarrierCall): Promise<unknown> {
  const signal = AbortSignal.any([call.signal, AbortSignal.timeout(ANSWER_MS)]);
  const { status, headers, body } = await carrierTestCall(server, signal).http.request(
    `https://api.example.dz${path}`,
    {
      method: 'POST',
      headers: { authorization: token },
    },
  );
  if (status === HTTP.unauthorized) throw new CarrierAuthError();
  if (status === HTTP.tooMany) throw new CarrierRateLimitedError(Number(headers['retry-after']));
  if (status >= HTTP.serverError) throw new CarrierUnavailableError();
  if (status !== HTTP.ok) throw new CarrierNoAnswerError();
  return JSON.parse(new TextDecoder().decode(body));
}

/** Parcels at a mock carrier that can cancel, validate and tell statuses, and a tracking that only takes notes. */
export function parcelActionsKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  let server: CarrierMockServer;
  let lastOrder = 0;
  /** How `check` ends the actions of a parcel that is no longer eligible. */
  const ineligible = new Map<string, ParcelActionEnd>();
  /** What the next settles throw. */
  const settleFaults: Error[] = [];
  const settled: (ParcelActionAnswer<ParcelActionKind> & { readonly kind: ParcelActionKind })[] = [];
  const { actionsOf, actionOf, run, expire } = parcelActionRunner(suite, kit);
  const app = () => suite.app;
  const a = () => suite.fixtures.a;

  /** Writes on the parcel before it may fail, so a test sees that a failed settle leaves nothing. */
  const settle =
    (kind: ParcelActionKind) =>
    async (tx: TenantScope, answer: ParcelActionAnswer<ParcelActionKind>): Promise<ParcelActionEnd> => {
      await app().get(ParcelRepository).update(tx, answer.parcelId, { rawStatus: kind });
      const fault = settleFaults.shift();
      if (fault !== undefined) throw fault;
      settled.push({ ...answer, kind });
      return answer.outcome === false ? { status: 'refused', code: 'test.refused' } : { status: 'done' };
    };

  beforeAll(async () => {
    server = await carrierMockServer({ routes: {} });
    const token = (account: { credentials: Readonly<Record<string, string>> }) => account.credentials['token'] ?? '';
    Object.assign(fakes.finds, {
      cancel: async (account: never, _parcel: ParcelRef, call: CarrierCall) =>
        ((await ask(server, '/cancel', token(account), call)) as { cancelled: boolean }).cancelled,
      validate: async (account: never, _parcels: readonly ParcelRef[], call: CarrierCall) =>
        ((await ask(server, '/validate', token(account), call)) as { validated: string[] }).validated,
      getStatuses: async (account: never, _parcels: readonly ParcelRef[], call: CarrierCall) =>
        ((await ask(server, '/statuses', token(account), call)) as { events: ParcelStatusEvent[] }).events,
    });
    const handlers = app().get(ParcelActionHandlers);
    for (const kind of ['undispatch', 'validate', 'refresh'] as const) {
      const check = (_scope: TenantScope, parcelId: string) => Promise.resolve(ineligible.get(parcelId) ?? null);
      handlers.register(kind, { check, settle: settle(kind) });
    }
  });
  beforeEach(() => {
    server.answer('POST /cancel', { synthetic: true, body: { cancelled: true } });
    settleFaults.length = 0;
    kit.jobs.length = 0;
  });
  // What a failed test left open: its job on the real queue finds nothing to run.
  afterEach(() => kit.api().sql(`DELETE FROM parcel_action WHERE status = 'open'`));
  afterAll(() => server.close());

  /** A parcel the carrier has, of no real order. */
  const parcelAt = async (carrierAccountId: string, business: BusinessFixture = a()) => {
    lastOrder += 1;
    const order = { codOrderId: String(lastOrder), orderId: '31', storeId: business.stores[0].id };
    const scope = await kit.api().scopeOf(business);
    const draft = { ...order, carrierAccountId, batchId: '9', reference: `ref-${order.codOrderId}` };
    const id = await insertParcel(app(), scope, draft);
    const trackingNumber = `A-${order.codOrderId}`;
    await kit
      .api()
      .sql(`UPDATE parcel SET state = 'dispatched', "trackingNumber" = $2, "dispatchedAt" = now() WHERE id = $1`, [
        id,
        trackingNumber,
      ]);
    return { id, trackingNumber };
  };

  /** Runs `work` in one transaction of the business, as tracking's request does. */
  const inTransaction = async <T>(work: (tx: TenantScope) => Promise<T>, business: BusinessFixture = a()) =>
    app()
      .get(TenantScopedTransactions)
      .run(await kit.api().scopeOf(business), work);

  const start = (kind: ParcelActionKind, parcelIds: readonly string[], business: BusinessFixture = a()) =>
    inTransaction((tx) => app().get(ParcelActions).start(tx, { kind, parcelIds, requestedById: '5' }), business);

  /** The jobs of parcel actions the kit held back, queued a moment after the commit. */
  const heldJobs = () =>
    (kit.jobs as unknown as (ParcelActionJob & { readonly delayMs?: number })[]).filter((job) => 'groupId' in job);

  /** An open cancel of a new parcel at a new account. */
  const aCancel = async () => {
    const accountId = await kit.account('finds');
    const parcel = await parcelAt(accountId);
    const { batchId } = await start('undispatch', [parcel.id]);
    return { accountId, parcel, batchId: batchId ?? '' };
  };

  return {
    server: () => server,
    /** The requests to `path` so far. */
    asked: (path: string) => server.requests.filter((request) => request.path === path).length,
    ineligible,
    settleFaults,
    settled,
    parcelAt,
    inTransaction,
    start,
    heldJobs,
    actionsOf,
    actionOf,
    run,
    aCancel,
    expire,
  };
}
