import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fileRowsOf } from '../../../order-ops/tests/integration/order-export-kit';
import { planOfList } from '../../../order-ops/tests/integration/query-plan-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { type RestAnswer, TEST_TIMEOUT_MS } from './carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from './dispatch-kit';

const suite = dispatchSuite(452);
const kit = dispatchKit(suite);

const IN_DOUBT_LIST = '/orders?tab=all&parcel=in-doubt&limit=100';
const UNKNOWN = `state = 'failed', "callStartedAt" = now()`;
const NEVER_SENT = `"neverSentAt" = now(), "neverSentBy" = 'member'`;
const FINISHED_PARCELS = 20_000;

describe('the "Parcel in doubt" filter (D6144)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const list = (query = '') => kit.api().rest('GET', `${IN_DOUBT_LIST}${query}`);
  const idsOf = (answer: RestAnswer): string[] =>
    (fieldsOf(answer)['items'] as { id: string }[]).map(({ id }) => id).sort();
  const sorted = (...orders: ConfirmedOrder[]) => orders.map(({ codOrderId }) => codOrderId).sort();

  let accountId = '';
  let unknown: ConfirmedOrder;
  let found: ConfirmedOrder;
  let elsewhere: ConfirmedOrder;

  const withParcel = async (change: string, store = a().stores[0]): Promise<ConfirmedOrder> => {
    const order = await kit.confirmed(store);
    const id = await kit.parcel(order, accountId);
    await kit.api().sql(`UPDATE parcel SET ${change} WHERE id = $1`, [id]);
    return order;
  };

  beforeAll(async () => {
    accountId = await kit.account('finds');
    unknown = await withParcel(UNKNOWN);
    found = await withParcel(`${UNKNOWN}, "foundNumber" = 'T-1', ${NEVER_SENT}`);
    elsewhere = await withParcel(UNKNOWN, a().stores[1]);
    await withParcel(`${UNKNOWN}, ${NEVER_SENT}`);
    await withParcel(`${UNKNOWN}, "foundNumber" = 'T-3', "handledAt" = now()`);
    await withParcel(`state = 'failed'`);
    await withParcel(`state = 'dispatched', "trackingNumber" = 'T-2'`);
    await kit.confirmed();
  }, TEST_TIMEOUT_MS);
  afterEach(() => kit.api().asOwner(a()));

  it('lists the orders nobody answered for and those the carrier has but the order does not follow', async () => {
    const every = await list();
    const ofOneStore = await list(`&storeIds=${a().stores[1].id}`);

    expect(every.status, every.text).toBe(200);
    expect(idsOf(every)).toEqual(sorted(unknown, found, elsewhere));
    expect(idsOf(ofOneStore)).toEqual(sorted(elsewhere));
  });

  it('shows another business none of them, and refuses a value it does not know', async () => {
    const malformed = await kit.api().rest('GET', '/orders?tab=all&parcel=lost');
    await kit.api().asOwner(suite.fixtures.b);

    expect(idsOf(await list())).toEqual([]);
    expect(malformed.status).toBe(400);
  });

  it('shows an agent only their own orders, and needs orders.view', async () => {
    const agent = await kit.api().member(a(), ['orders.view']);
    const mine = [agent.administratorId, unknown.codOrderId];
    await kit.api().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', mine);
    await kit.api().team.signIn(agent, a().stores[0]);
    const own = await list();
    await kit.api().asMember(a(), ['orders.dispatch']);
    const without = await list();

    expect(idsOf(own)).toEqual(sorted(unknown));
    expect(without.status).toBe(403);
  });

  it('exports the same orders', async () => {
    const answer = await kit.api().rest('POST', '/orders/export', {
      storeId: a().stores[0].id,
      scope: 'all',
      query: { tab: 'all', parcel: 'in-doubt' },
      template: 'delivery-sheet',
      format: 'csv',
    });

    expect(answer.status, answer.text).toBe(200);
    const [, ...rows] = await fileRowsOf(suite.app, String(fieldsOf(answer)['downloadUrl']), 'csv');
    expect(rows).toHaveLength(2);
  });

  it('reads no finished parcel, however many there are', async () => {
    await kit.api().sql(
      `INSERT INTO parcel SELECT (jsonb_populate_record(p, jsonb_build_object('id', 2000000000 + n, 'codOrderId', 2000000000 + n,
         'state', 'failed', 'callStartedAt', NULL, 'reference', 'finished-' || n))).*
       FROM parcel p, generate_series(1, $2::int) n
       WHERE p.id = (SELECT min(id) FROM parcel WHERE "codOrderId" = $1)`,
      [unknown.codOrderId, FINISHED_PARCELS],
    );
    await kit.api().sql('ANALYZE parcel');

    const { answer, plan } = await planOfList(suite.app, list, 'doubted."codOrderId"');

    expect(idsOf(answer)).toEqual(sorted(unknown, found, elsewhere));
    expect(plan.scannedWhole).not.toContain('parcel');
    expect(plan.rowsRead('parcel')).toBeLessThan(200);
  });
});
