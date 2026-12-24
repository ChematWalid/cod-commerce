import { describe, expect, it } from 'vitest';
import {
  accountOf,
  fieldsRefused,
  OWN_PARCEL,
  PARCEL,
  type Reply,
  ROUTES,
  statusesOf,
  world,
} from '../fixtures/ecotrack-world';

const YES: Reply = { json: { success: true } };
const NOT_CHANGEABLE: Reply = { status: 422, json: { success: false, error: 10_001, message: 'synthetic' } };
const presentStatus = (status: string): Reply => statusesOf({ ECO1: { status, activity: [] } });
const NOT_TOLD = statusesOf([]);
const HOSTILE = { ...PARCEL, trackingNumber: 'E&tracking=X#/' };
const ENCODED = 'E%26tracking%3DX%23%2F';

describe('validate', () => {
  it('answers the numbers the carrier validated, each asked for once', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.validate, ({ url }) =>
      url.searchParams.get('tracking') === 'ECO1' ? YES : { json: { success: false, error: 10_009 } },
    );

    // Act
    const validated = await adapter.validate(accountOf(), [PARCEL, { ...PARCEL, trackingNumber: 'ECO2' }], site.call);

    // Assert
    expect(validated).toEqual(['ECO1']);
    expect(site.asked.map(({ url }) => url.search)).toEqual(['?tracking=ECO1', '?tracking=ECO2']);
  });

  it.each([
    ['waits to leave, so it was validated before', presentStatus('prete_a_expedier'), ['ECO1']],
    ['is on its way', presentStatus('en_hub'), ['ECO1']],
    ['was cancelled', presentStatus('annulé'), []],
    ['is not told of', NOT_TOLD, []],
    ['is refused', fieldsRefused('trackings'), []],
  ])('reads "no longer changeable" by the present status: the parcel %s', async (_name, status, expected) => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.validate, NOT_CHANGEABLE).on(ROUTES.statuses, status);

    // Act and assert
    expect(await adapter.validate(accountOf(), [PARCEL], site.call)).toEqual(expected);
  });

  it('does not take an unknown number for validated', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.validate, fieldsRefused('tracking'));

    // Act and assert
    expect(await adapter.validate(accountOf(), [OWN_PARCEL], site.call)).toEqual([]);
  });
});

describe('cancel', () => {
  it('is done when the carrier says so', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.cancel, YES);

    // Act and assert
    expect(await adapter.cancel(accountOf(), PARCEL, site.call)).toBe(true);
    expect(site.sent('DELETE')).toEqual(['/api/v1/delete/order?tracking=ECO1']);
  });

  it.each([
    ['waits to leave', presentStatus('prete_a_expedier'), false],
    ['is on its way', presentStatus('en_livraison'), false],
    ['was cancelled before', presentStatus('annule'), true],
    ['is not told of', NOT_TOLD, false],
  ])('reads "no longer changeable" by the present status: the parcel %s', async (_name, status, isCancelled) => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.cancel, NOT_CHANGEABLE).on(ROUTES.statuses, status);

    // Act and assert
    expect(await adapter.cancel(accountOf(), OWN_PARCEL, site.call)).toBe(isCancelled);
  });

  it.each([
    ['this login made', OWN_PARCEL, fieldsRefused('tracking'), true],
    ['another login may have made', PARCEL, fieldsRefused('tracking'), false],
    ['another login made', { ...PARCEL, isSameLogin: false }, fieldsRefused('tracking'), false],
    ['the carrier still knows', OWN_PARCEL, { json: { activity: [] } }, false],
  ])('takes a refused number for deleted only when it is one %s', async (_name, parcel, info, isCancelled) => {
    // Arrange: the docs do not say what a refused deletion means, so the number is asked for on its own
    const { site, adapter } = world();
    site.on(ROUTES.cancel, fieldsRefused('tracking')).on(ROUTES.info, info);

    // Act and assert
    expect(await adapter.cancel(accountOf(), parcel, site.call)).toBe(isCancelled);
  });
});

describe('a hostile tracking number', () => {
  it('stays one value of the query', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.validate, YES).on(ROUTES.cancel, YES);

    // Act
    await adapter.validate(accountOf(), [HOSTILE], site.call);
    await adapter.cancel(accountOf(), HOSTILE, site.call);
    await adapter.getLabels(accountOf(), [HOSTILE], site.call);

    // Assert
    expect(site.asked.map(({ url }) => `${url.pathname}${url.search}${url.hash}`)).toEqual([
      `/api/v1/valid/order?tracking=${ENCODED}`,
      `/api/v1/delete/order?tracking=${ENCODED}`,
      `/api/v1/get/order/label?tracking=${ENCODED}`,
    ]);
  });
});
