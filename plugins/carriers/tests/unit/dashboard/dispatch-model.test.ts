import { type DispatchBatchResult, DISPATCH_REASONS, TRACKING_STATUSES } from '@cod/shared';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  groupByAgent,
  needsRecall,
  originChoiceOf,
  originsToChooseOf,
  outcomesOf,
  parcelSettled,
  pollIntervalOf,
  type SentBatch,
  summaryOf,
  unansweredIdsOf,
} from '../../../dashboard/model/dispatch';
import {
  dispatchMessageIdsOf,
  REASON_MESSAGE_IDS,
  TRACKING_MESSAGE_IDS,
} from '../../../dashboard/model/dispatch-messages';

const result = (over: Partial<DispatchBatchResult> = {}): DispatchBatchResult => ({
  dispatchBatchId: '1' as DispatchBatchResult['dispatchBatchId'],
  dispatchedOrders: [],
  nonDispatchedOrders: [],
  wrongPhone: [],
  provinceUnavailable: [],
  townUnavailable: [],
  stockShort: [],
  locationShort: [],
  carrierAuthFailed: [],
  carrierRateLimited: [],
  senderBalanceRequired: [],
  validationQueued: [],
  failureReasons: [],
  pending: [],
  ...over,
});
const ids = (...values: string[]) => values as unknown as DispatchBatchResult['pending'];
const failure = (codOrderId: string, reason: DispatchBatchResult['failureReasons'][number]['reason']) => ({
  codOrderId: codOrderId as DispatchBatchResult['dispatchBatchId'],
  reason,
  detail: null,
});
const sent = (orderIds: string[], over: Partial<SentBatch> = {}): SentBatch => ({
  ids: orderIds,
  refused: [],
  result: undefined,
  errorId: null,
  ...over,
});

describe('the dispatch dialog model', () => {
  it('groups the orders by the agent chosen for each, keeping their order', () => {
    const groups = groupByAgent(['1', '2', '3'], { '1': 'a', '2': 'b', '3': 'a' });

    expect(groups).toEqual([
      { agentId: 'a', ids: ['1', '3'] },
      { agentId: 'b', ids: ['2'] },
    ]);
  });

  it('polls every second until nothing is pending, and stops on a failed poll', () => {
    expect(pollIntervalOf(undefined, false)).toBe(1000);
    expect(pollIntervalOf(result({ pending: ids('1') }), false)).toBe(1000);
    expect(pollIntervalOf(result(), false)).toBe(false);
    expect(pollIntervalOf(result({ pending: ids('1') }), true)).toBe(false);
  });

  it('merges the results of several batches and counts them together', () => {
    const batches = [
      sent(['1', '2'], {
        result: result({ dispatchedOrders: ids('1'), failureReasons: [failure('2', 'wrongPhone')] }),
      }),
      sent(['3'], { result: result({ pending: ids('3') }) }),
      sent(['4'], { errorId: 'carriers.error-generic' }),
    ];

    const outcomes = outcomesOf(batches);

    expect(outcomes.get('1')).toEqual({ kind: 'dispatched' });
    expect(outcomes.get('2')).toEqual({ kind: 'refused', reason: 'wrongPhone' });
    expect(outcomes.get('3')).toEqual({ kind: 'pending' });
    expect(outcomes.get('4')).toEqual({ kind: 'unsent', errorId: 'carriers.error-generic' });
    expect(summaryOf(outcomes)).toEqual({ dispatched: 1, total: 4, pending: 1 });
  });

  it('shows what the POST refused before the first poll, and an order the poll does not list', () => {
    const unread = outcomesOf([sent(['1', '2'], { refused: [failure('1', 'notFound')] })]);
    const read = outcomesOf([sent(['1'], { refused: [failure('1', 'notFound')], result: result() })]);

    expect(unread.get('1')).toEqual({ kind: 'refused', reason: 'notFound' });
    expect(unread.get('2')).toEqual({ kind: 'pending' });
    expect(read.get('1')).toEqual({ kind: 'refused', reason: 'notFound' });
  });

  it('keeps where the units are, which only the POST says', () => {
    const unitsAt = [{ item: 'Kaftan', location: 'Depot', quantity: 2 }];
    const refused = [{ ...failure('1', 'locationShort'), unitsAt }];
    const read = result({ failureReasons: [failure('1', 'locationShort')] });

    expect(outcomesOf([sent(['1'], { refused, result: read })]).get('1')).toEqual({
      kind: 'refused',
      reason: 'locationShort',
      unitsAt,
    });
  });

  it('offers the locations of one store when there is a choice, and none for orders of two stores', () => {
    const [shop, depot, other] = ['1', '2', '3'].map((id) => ({ id, name: `L${id}`, isDefault: id === '1' }));
    const of = (...origins: (typeof shop)[]) => ({ origins: origins.flatMap((origin) => origin ?? []) });

    expect(originsToChooseOf([of(shop, depot), of(shop, depot)]).map(({ id }) => id)).toEqual(['1', '2']);
    expect(originsToChooseOf([of(shop)])).toEqual([]);
    expect(originsToChooseOf([of(shop, depot), of(other, depot)])).toEqual([]);
    expect(originsToChooseOf([of(shop, depot), of()])).toEqual([]);
    expect(originsToChooseOf([])).toEqual([]);
  });

  it('shows the default location but names one only once the member picked it', () => {
    const origins = [
      { id: '1', name: 'Depot', isDefault: false },
      { id: '2', name: 'Shop', isDefault: true },
    ];

    expect(originChoiceOf(origins, undefined)).toEqual({ shownId: '2', locationId: undefined });
    expect(originChoiceOf(origins, '1')).toEqual({ shownId: '1', locationId: '1' });
    expect(originChoiceOf(origins, '2')).toEqual({ shownId: '2', locationId: '2' });
    expect(originChoiceOf(origins, 'closed since')).toEqual({ shownId: '2', locationId: undefined });
    expect(originChoiceOf([], '1')).toEqual({ shownId: undefined, locationId: undefined });
  });

  it.each([
    [false, { state: 'carriers.shipment-state-failed', reason: 'carriers.reason-no-answer' }],
    [true, { state: 'carriers.shipment-own-order', reason: null }],
  ])('says what became of an unanswered parcel, with an order of its own: %s', (hasOwnOrder, messages) => {
    expect(dispatchMessageIdsOf({ state: 'failed', reason: 'carrierNoAnswer', hasOwnOrder })).toEqual(messages);
  });

  it('lets a later send decide an order, and offers again only the unanswered ones', () => {
    const first = sent(['1', '2'], {
      result: result({ failureReasons: [failure('1', 'carrierNoAnswer'), failure('2', 'carrierUnavailable')] }),
    });

    expect(unansweredIdsOf(outcomesOf([first]))).toEqual(['1']);

    const again = sent(['1'], { result: result({ dispatchedOrders: ids('1') }) });
    const outcomes = outcomesOf([first, again]);
    expect(unansweredIdsOf(outcomes)).toEqual([]);
    expect(summaryOf(outcomes)).toEqual({ dispatched: 1, total: 2, pending: 0 });
  });

  it('asks to recall the parcel of a cancelled order only once the carrier has it', () => {
    expect(needsRecall(true, { state: 'dispatched' })).toBe(true);
    expect(needsRecall(false, { state: 'dispatched' })).toBe(false);
    expect(needsRecall(true, { state: 'failed' })).toBe(false);
    expect(needsRecall(true, null)).toBe(false);
  });

  it('counts an order a received batch lists nowhere as not found', () => {
    const outcomes = outcomesOf([sent(['1', '2'], { result: result({ pending: ids('2') }) })]);

    expect(outcomes.get('1')).toEqual({ kind: 'refused', reason: 'notFound' });
    expect(outcomes.get('2')).toEqual({ kind: 'pending' });
  });

  it('tells the order page once a parcel it has seen is no longer on its way', () => {
    expect(parcelSettled(undefined, 'dispatched')).toBe(false);
    expect(parcelSettled('dispatching', 'dispatching')).toBe(false);
    expect(parcelSettled(null, 'dispatching')).toBe(false);
    expect(parcelSettled('dispatching', 'dispatched')).toBe(true);
    expect(parcelSettled('dispatching', 'failed')).toBe(true);
    expect(parcelSettled(null, 'dispatched')).toBe(true);
    expect(parcelSettled('dispatched', 'dispatched')).toBe(false);
  });

  it.each(['ar', 'en'])('says every reason in %s', (language) => {
    const catalogue = readFileSync(resolve(__dirname, `../../../dashboard/i18n/${language}.po`), 'utf8');
    const said = (id: string) => new RegExp(`msgid "${id}"\\nmsgstr "[^"]`).test(catalogue);

    expect(Object.values(REASON_MESSAGE_IDS).filter((id) => !said(id))).toEqual([]);
  });

  it('has a text for every reason and every tracking status', () => {
    expect(Object.keys(REASON_MESSAGE_IDS).sort()).toEqual([...DISPATCH_REASONS].sort());
    expect(Object.keys(TRACKING_MESSAGE_IDS).sort()).toEqual([...TRACKING_STATUSES].sort());
  });
});
