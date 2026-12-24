import { CarrierInconclusiveError, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accepted,
  accountOf,
  type Asked,
  DAY_MS,
  NOW,
  pageOf,
  rejected,
  type Reply,
  ROUTES,
  row,
  world,
} from '../fixtures/ecotrack-world';

const other = (tracking: string) => row({ tracking, reference: '9002' });
const CANCELLED = row({ tracking: 'ECO0', status: 'annule' });

/** The carrier's list cut in `pages`; `totals` says what each page counts when that changes meanwhile. */
const listOf =
  (pages: readonly (readonly object[])[], totals: readonly number[] = []) =>
  ({ url }: Asked): Reply => {
    const page = Number(url.searchParams.get('page'));
    const total = totals[page - 1] ?? pages.flat().length;
    return pageOf(pages[page - 1] ?? [], { current_page: page, last_page: pages.length, total });
  };

function search(answer: Reply | ((asked: Asked) => Reply), { now = NOW, reference = '9001' } = {}) {
  const { site, adapter, sentTo } = world({ now });
  site.on(ROUTES.find, answer);
  return { found: adapter.findParcel(accountOf(), reference, site.call), sentTo };
}

describe('findParcel', () => {
  it('finds the parcel in the list from the day before its reference was made', async () => {
    // Act
    const { found, sentTo } = search(pageOf([other('ECO2'), row()]));

    // Assert
    expect(await found).toEqual(accepted(false));
    expect(sentTo(ROUTES.find)).toEqual(['/api/v1/get/orders?page=1&start_date=2024-12-31']);
  });

  it('says there is none only after every page', async () => {
    // Act
    const { found, sentTo } = search(listOf([[other('ECO2')], [other('ECO3')], [other('ECO4')]]));

    // Assert
    expect(await found).toBeNull();
    expect(sentTo(ROUTES.find).map((path) => new URLSearchParams(path.split('?')[1]).get('page'))).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('reads 15 pages, and proves nothing of a longer list', async () => {
    // Arrange
    const pagesOf = (count: number) => Array.from({ length: count }, (_, index) => [other(`E${String(index)}`)]);

    // Act and assert
    expect(await search(listOf(pagesOf(15))).found).toBeNull();
    const tooLong = search(listOf(pagesOf(16)));
    await expect(tooLong.found).rejects.toBeInstanceOf(CarrierInconclusiveError);
    expect(tooLong.sentTo(ROUTES.find)).toHaveLength(1);
  });

  it.each([
    ['whose total moves', listOf([[other('ECO2')], [other('ECO3')]], [2, 3])],
    ['that shows a parcel twice', listOf([[other('ECO2')], [other('ECO2')]])],
  ])('proves nothing by a list %s, which is no outage', async (_name, answer) => {
    await expect(search(answer).found).rejects.toBeInstanceOf(CarrierInconclusiveError);
  });

  it.each<[string, Reply]>([
    ['that answers another page', pageOf([], { current_page: 2 })],
    ['with a parcel it cannot read', pageOf([other('ECO\u202E2')])],
    ['with a reference written as a number', pageOf([row({ reference: 9001 })])],
    ['with more parcels than a page holds', pageOf(Array.from({ length: 101 }, (_, i) => other(`E${String(i)}`)))],
    ['that refuses the question', { status: 422, json: { errors: { start_date: ['synthetic'] } } }],
  ])('counts as no answer at all a list %s', async (_name, answer) => {
    await expect(search(answer).found).rejects.toStrictEqual(new CarrierNoAnswerError());
  });

  it.each([
    ['older than 80 days', { now: NOW + 80 * DAY_MS }],
    ['that is no id of ours', { reference: 'A-1' }],
  ])('asks nothing about a reference %s', async (_name, options) => {
    // Act
    const { found, sentTo } = search(pageOf([]), options);

    // Assert
    await expect(found).rejects.toBeInstanceOf(CarrierInconclusiveError);
    expect(sentTo(ROUTES.find)).toEqual([]);
  });

  it('answers a cancelled parcel as refused, and a live one before it', async () => {
    // Act
    const [cancelled, live] = [search(listOf([[CANCELLED], [other('ECO2')]])), search(listOf([[CANCELLED], [row()]]))];

    // Assert
    expect(await cancelled.found).toEqual(rejected('parcel-cancelled'));
    expect(await live.found).toEqual(accepted(false));
  });

  it('does not call a parcel cancelled by a list that moved, which may hide a live one', async () => {
    // Act
    const { found } = search(listOf([[CANCELLED], [other('ECO2')]], [2, 3]));

    // Assert
    await expect(found).rejects.toBeInstanceOf(CarrierInconclusiveError);
  });

  it('never validates a found parcel, which may carry an older version of the order', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.find, pageOf([row({ status: 'prete_a_expedier' })]));

    // Act
    const found = await adapter.findParcel(accountOf({ autoValidate: true }), '9001', site.call);

    // Assert
    expect(found).toEqual(accepted(true));
    expect(site.sent('POST')).toEqual([]);
  });
});
