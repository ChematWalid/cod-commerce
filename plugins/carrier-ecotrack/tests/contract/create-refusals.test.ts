import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accepted,
  accountOf,
  fieldsRefused,
  made,
  pageOf,
  parcelOf,
  rejected,
  type Reply,
  resultOf,
  row,
  ROUTES,
  world,
} from '../fixtures/ecotrack-world';

const UNSURE = resultOf({ success: false, error: 10_009 });

describe('an answer that does not tell', () => {
  it.each<[string, Reply]>([
    ['no entry', { json: { results: {} } }],
    ['an empty list', { json: { results: [] } }],
    ['the entry of another parcel', { json: { results: { '1': made } } }],
    ['a yes without a number', resultOf({ success: true })],
    ['a number with a bidi character', resultOf({ success: true, tracking: 'ECO\u202E1' })],
    ['a number with a line break', resultOf({ success: true, tracking: 'ECO\n1' })],
    ['a refusal with a number', resultOf({ success: false, tracking: 'ECO1' })],
    ['an empty entry', resultOf(null)],
  ])('gives no outcome for %s, and reports it', async (_name, reply) => {
    // Arrange
    const { site, create, seen, sentTo } = world();
    site.on(ROUTES.create, reply);

    // Act and assert
    expect(await create()).toEqual([]);
    expect(seen).toEqual(['create answer_unreadable']);
    expect(sentTo(ROUTES.create)).toHaveLength(1);
  });

  it('gives a "__proto__" or "constructor" entry no effect', async () => {
    // Arrange
    const { site, create } = world();
    const entry = '{"success":true,"tracking":"ECO1"}';
    site.on(ROUTES.create, { text: `{"results":{"__proto__":${entry},"constructor":${entry}}}` });

    // Act and assert
    expect(await create()).toEqual([]);
    expect(Object.hasOwn(Object.prototype, 'tracking')).toBe(false);
  });
});

describe('a refusal the carrier is sure of', () => {
  it.each([
    [{ telephone: ['synthetic'] }, 'wrongPhone'],
    [{ code_wilaya: ['synthetic'] }, 'provinceUnavailable'],
    [{ commune: ['synthetic'] }, 'townUnavailable'],
    [{ success: false, error: 10_002 }, 'provinceUnavailable'],
  ] as const)('answers %j without a lookup', async (entry, reason) => {
    // Arrange
    const { site, create, sentTo } = world();
    site.on(ROUTES.create, { ...resultOf(entry), status: 422 });

    // Act and assert
    expect(await create()).toEqual([rejected('carrier-refused', reason)]);
    expect(sentTo(ROUTES.find)).toEqual([]);
  });
});

describe('a refusal that may hide a parcel', () => {
  it.each<[string, Reply]>([
    ['an unknown code', UNSURE],
    ['a refused reference', resultOf({ reference: ['synthetic'] })],
    ['a refusal of the whole request', fieldsRefused('orders')],
  ])('is looked up for %s, and is a yes when the parcel is there', async (_name, reply) => {
    // Arrange
    const { site, create, sentTo } = world();
    site.on(ROUTES.create, reply).on(ROUTES.find, pageOf([row()]));

    // Act and assert
    expect(await create()).toEqual([{ ...accepted(false), alreadyExisted: true }]);
    expect(sentTo(ROUTES.find)).toHaveLength(1);
    expect(sentTo(ROUTES.create)).toHaveLength(1);
  });

  it.each([
    ['there is certainly none', pageOf([]), rejected('carrier-refused')],
    ['it is there, cancelled', pageOf([row({ status: 'annule' })]), rejected('parcel-cancelled')],
    ['it still waits', pageOf([row({ status: 'prete_a_expedier' })]), { ...accepted(true), alreadyExisted: true }],
  ])('when %s', async (_name, found, outcome) => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, UNSURE).on(ROUTES.find, found);

    // Act and assert
    expect(await create()).toEqual([outcome]);
  });

  it.each<[string, Reply]>([
    ['gets a 401', { status: 401 }],
    ['is told the token is wrong', { json: { success: false, message: 'INVALID_TOKEN' } }],
    ['gets a 429', { status: 429 }],
    ['gets a 500', { status: 500 }],
    ['gets no answer', { error: new CarrierNoAnswerError() }],
    ['gets an HTML page', { text: '<html></html>' }],
    ['breaks on our side', { error: new TypeError('synthetic') }],
    ['finds too long a list', pageOf([], { last_page: 16 })],
    ['finds a list that moved', pageOf([], { total: 1 })],
  ])('throws nothing and says nothing when the lookup %s', async (_name, found) => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, UNSURE).on(ROUTES.find, found);

    // Act and assert
    expect(await create()).toEqual([]);
  });
});

describe('the buyer', () => {
  it('is in no address and no outcome, whatever the carrier quotes', async () => {
    // Arrange
    const { site, create, problems } = world();
    const quote = 'Synthetic Buyer Name 0555000001 Cité synthetique 1';
    const account = accountOf({ autoValidate: true });
    site
      .on(ROUTES.create, resultOf({ success: false, error: 10_009, message: quote }))
      .on(ROUTES.find, pageOf([]))
      .on(ROUTES.validate, { json: { success: true } });

    // Act
    const outcomes = [...(await create(parcelOf(), account))];
    site.on(ROUTES.create, resultOf({ telephone: [quote] }));
    outcomes.push(...(await create(parcelOf(), account)));
    site.on(ROUTES.create, resultOf(made));
    outcomes.push(...(await create(parcelOf(), account)));

    // Assert
    const said = JSON.stringify([outcomes, problems, site.asked.map(({ url }) => decodeURIComponent(url.href))]);
    expect(outcomes.map(({ kind }) => kind)).toEqual(['rejected', 'rejected', 'accepted']);
    expect(said).not.toMatch(/Buyer|555000001|synthetique/i);
  });
});
