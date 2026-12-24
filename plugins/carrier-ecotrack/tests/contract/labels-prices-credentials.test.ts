import { CarrierAuthError, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { accountOf, fieldsRefused, PARCEL, type Reply, ROUTES, world } from '../fixtures/ecotrack-world';

const PDF = '%PDF-1.7 synthetic';

describe('getLabels', () => {
  it("gives the carrier's PDF of one parcel", async () => {
    // Arrange
    const { site, adapter, seen } = world();
    site.on(ROUTES.label, { text: PDF });

    // Act
    const label = await adapter.getLabels(accountOf(), [PARCEL], site.call);

    // Assert
    expect(new TextDecoder().decode(label ?? undefined)).toBe(PDF);
    expect(site.sent('GET')).toEqual(['/api/v1/get/order/label?tracking=ECO1']);
    expect(seen).toEqual([]);
  });

  it.each([[[]], [[PARCEL, PARCEL]]])('has none for %j, and asks nothing', async (parcels) => {
    // Arrange
    const { site, adapter } = world();

    // Act and assert
    expect(await adapter.getLabels(accountOf(), parcels, site.call)).toBeNull();
    expect(site.asked).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['an HTML page', { text: '<html></html>' }],
    ['nothing', { text: '' }],
    ['a redirect', { status: 302, headers: { location: 'https://other.example/label.pdf' } }],
    ['an unknown number', fieldsRefused('tracking')],
    ['a PDF under a 404', { status: 404, text: PDF }],
  ])('has none, reported, when the carrier answers %s', async (_name, reply) => {
    // Arrange
    const { site, adapter, seen } = world();
    site.on(ROUTES.label, reply);

    // Act and assert
    expect(await adapter.getLabels(accountOf(), [PARCEL], site.call)).toBeNull();
    expect(seen).toEqual(['labels answer_unreadable']);
    expect(site.asked).toHaveLength(1);
  });
});

describe('syncPrices', () => {
  const sync = (livraison: unknown) => {
    const { site, adapter, seen } = world();
    site.on(ROUTES.fees, { json: { livraison } });
    return { prices: adapter.syncPrices(accountOf(), site.call), seen };
  };

  it('gives the prices it can use, and reports the others once', async () => {
    // Act
    const { prices, seen } = sync([
      { wilaya_id: 16, tarif: '400', tarif_stopdesk: '250' },
      { wilaya_id: 6, tarif: 'gratuit', tarif_stopdesk: '-1' },
    ]);

    // Assert
    expect(await prices).toEqual([{ provinceCode: '16', codeOns: null, home: 400, desk: 250 }]);
    expect(seen).toEqual(['prices price_unreadable']);
  });

  it.each([[[]], [[{ wilaya_id: 16, tarif: '0', tarif_stopdesk: '0' }]]])(
    'changes nothing for a table without a usable price: %j',
    async (livraison) => {
      expect(await sync(livraison).prices).toBeNull();
    },
  );

  it('throws for a refused question', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.fees, fieldsRefused('synthetic'));

    // Act and assert
    await expect(adapter.syncPrices(accountOf(), site.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
  });
});

describe('validateCredentials', () => {
  it('accepts a token the carrier accepts, sent whole whatever its characters', async () => {
    // Arrange
    const { site, adapter } = world();
    const apiToken = 'synthetic+t&k=n#1';
    site.on(ROUTES.check, { json: { success: true, message: 'VALID_TOKEN' } });

    // Act
    await expect(
      adapter.validateCredentials(accountOf({ credentials: { apiToken } }), site.call),
    ).resolves.toBeUndefined();

    // Assert
    expect(site.asked[0]?.url.searchParams.get('api_token')).toBe(apiToken);
    expect(site.asked[0]?.headers).toMatchObject({ authorization: `Bearer ${apiToken}` });
  });

  it.each<Reply>([
    { json: { success: false, message: 'INVALID_TOKEN' } },
    { json: { success: false, message: 'TOKEN_NOT_ALLOWED' } },
    { status: 403, json: { success: false, message: 'TOKEN_NOT_ALLOWED' } },
    { json: { success: false } },
    fieldsRefused('api_token'),
  ])('refuses a token on %j', async (reply) => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.check, reply);

    // Act and assert
    await expect(adapter.validateCredentials(accountOf(), site.call)).rejects.toBeInstanceOf(CarrierAuthError);
  });
});
