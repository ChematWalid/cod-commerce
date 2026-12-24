import { RETURN_ROUTES as R, type ReturnRow, type ReturnsPage, type ReturnViewCount } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { Logger } from '@vendure/core';
import { beforeEach } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { pathOf, type RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { returnsKit } from './returns-kit';

const queryOf = (query: Readonly<Record<string, string>>): string => new URLSearchParams(query).toString();

/** The reading routes as the signed-in member, and returns to read. */
export function listKit(suite: IntakeSuite, dispatching: ReturnType<typeof dispatchKit>) {
  const { delivered, opened, lineOf, set } = returnsKit(suite, dispatching);
  const { api } = dispatching;

  /** What the server logged of the current test: the only place a 500 says its own error. */
  const logger = new RecordingLogger();
  beforeEach(() => {
    logger.lines.length = 0;
    Logger.useLogger(logger);
  });
  const failed = (path: string, { status, text }: RestAnswer): Error =>
    new Error([`GET ${path} answered ${String(status)}: ${text}`, ...logger.lines].join('\n'));

  /** Any answer of the client's own making; a fault of the server fails the test. */
  const get = async (path: string, query: Readonly<Record<string, string>> = {}): Promise<RestAnswer> => {
    const answer = await api().rest('GET', `${path}?${queryOf(query)}`);
    if (answer.status >= 500) throw failed(path, answer);
    return answer;
  };
  /** The body of a request that must succeed. */
  const read = async <T>(path: string, query: Readonly<Record<string, string>>): Promise<T> => {
    const answer = await get(path, query);
    if (answer.status !== 200) throw failed(path, answer);
    return answer.body as unknown as T;
  };
  const list = (query: Readonly<Record<string, string>> = {}): Promise<ReturnsPage> => read(R.list, query);
  const idsOf = async (query: Readonly<Record<string, string>> = {}): Promise<string[]> =>
    (await list(query)).items.map(({ id }) => id);
  const counts = async (query: Readonly<Record<string, string>> = {}): Promise<number[]> =>
    (await read<ReturnViewCount[]>(R.counts, query)).map(({ count }) => count);
  const one = (returnId: string) => get(pathOf(R.one, returnId));
  const scan = (code: string) => get(R.scan, { code });
  const scanned = async (code: string): Promise<string[]> =>
    (await read<{ items: ReturnRow[] }>(R.scan, { code })).items.map(({ id }) => id);

  /** A delivered order of `quantity` units with an open return of all of them. */
  const anOpenReturn = async (quantity = 1, store?: StoreFixture) => {
    const order = await delivered(quantity, store);
    const returnId = await opened(order.codOrderId, { itemId: await lineOf(order.codOrderId), quantity });
    return { ...order, returnId };
  };
  const openedAt = (returnId: string, at: string) =>
    api().sql('UPDATE return_record SET "openedAt" = $2 WHERE id = $1', [returnId, at]);
  /** Gives the order's parcel this tracking number. */
  const tracked = (codOrderId: string, trackingNumber: string) =>
    set(codOrderId, `"trackingNumber" = '${trackingNumber}'`);
  const orderNumberOf = async (codOrderId: string): Promise<string> => {
    const [row] = await api().sql<{ orderNumber: string }>('SELECT "orderNumber" FROM cod_order WHERE id = $1', [
      codOrderId,
    ]);
    return row?.orderNumber ?? '';
  };
  /** The order's number as staff type it: with and without the hash, spaced and padded. */
  const typedNumbersOf = async (codOrderId: string): Promise<string[]> => {
    const digits = String(Number((await orderNumberOf(codOrderId)).slice(1)));
    return [`#${digits}`, digits, ` # ${digits} `, `#${digits.padStart(8, '0')}`];
  };
  const forgetReturns = () => api().sql('DELETE FROM return_record');

  return {
    ...{ get, list, idsOf, counts, one, scan, scanned },
    ...{ anOpenReturn, openedAt, tracked, orderNumberOf, typedNumbersOf, forgetReturns },
  };
}
