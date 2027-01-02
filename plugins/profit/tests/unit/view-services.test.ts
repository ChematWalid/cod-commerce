import { ADS_LISTED_MAX, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AdProfitsService } from '../../application/ad-profits.service';
import { ProductProfitsService } from '../../application/product-profits.service';
import type { ViewPorts } from '../../application/view-ports';
import { WilayaProfitsService } from '../../application/wilaya-profits.service';
import type { ViewFigures } from '../../domain/view-figures';

const SCOPE = { businessId: toBusinessId('9') };
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };
const ALL = { ...DECEMBER, sort: 'collected', view: 'all', spread: false } as const;
const [SEES, BLIND] = [{ seesBuyPrices: true }, { seesBuyPrices: false }];
const WINDOW = { limit: 10 };

const figures = (key: string | null, more: Partial<ViewFigures> = {}): ViewFigures => ({
  ...{ key, isOutside: false, profit: 0, collected: 0, adCost: null, isIncomplete: false },
  ...{ delivered: 0, cameBack: 0, placed: 0, ...more },
});
const OUTSIDE = figures(null, { isOutside: true, profit: -700, collected: 40, adCost: 200, isIncomplete: true });

function portsOver(rows: readonly ViewFigures[]): ViewPorts {
  const read = () => Promise.resolve(rows);
  return {
    views: { ofProducts: read, ofWilayas: read, ofAds: read },
    names: {
      of: (_scope, ids) => Promise.resolve(new Map(ids.filter((id) => id !== '404').map((id) => [id, 'Shirt']))),
    },
    stores: { has: () => Promise.resolve(true) },
    signals: { measured: (_view, _scope, work) => work() },
  };
}

describe('the products of a range', () => {
  const rows = [
    figures('3', { profit: 900, collected: 2_000, delivered: 2, cameBack: 1 }),
    figures('4', { profit: -10, collected: 1_000, delivered: 1, isIncomplete: true }),
    figures(null, { collected: 500 }),
    OUTSIDE,
  ];
  const service = new ProductProfitsService(portsOver(rows));

  it('tell what each sold and earned, and what is tied to none', async () => {
    expect(await service.list(SCOPE, ALL, WINDOW, SEES)).toEqual({
      rows: [
        {
          ...{ productId: '3', name: 'Shirt', delivered: 2, deliveryRate: { percent: 67, of: 3, count: 2 } },
          ...{ collected: 2_000, profit: 900, perDelivered: { state: 'known', amount: 450 }, incomplete: false },
        },
        {
          ...{ productId: '4', name: 'Shirt', delivered: 1, deliveryRate: { percent: 100, of: 1, count: 1 } },
          ...{ collected: 1_000, profit: -10, perDelivered: { state: 'incomplete' }, incomplete: true },
        },
        {
          ...{ productId: null, name: null, delivered: 0, deliveryRate: null },
          ...{ collected: 500, profit: 0, perDelivered: { state: 'none' }, incomplete: false },
        },
      ],
      tiedToNoProduct: { collected: 40, profit: -700, incomplete: true },
      next: null,
    });
  });

  it('leave out every figure that tells a profit for who may not see buy prices', async () => {
    const { rows: shown, ...rest } = await service.list(SCOPE, ALL, WINDOW, BLIND);

    expect(Object.keys(shown[0] ?? {})).toEqual(['productId', 'name', 'delivered', 'deliveryRate', 'collected']);
    expect(rest).toEqual({ next: null, tiedToNoProduct: { collected: 40 } });
  });

  it('are only those below 0 when asked for what loses money', async () => {
    const { rows: losing } = await service.list(SCOPE, { ...ALL, view: 'losing' }, WINDOW, SEES);

    expect(losing.map(({ productId }) => productId)).toEqual(['4']);
  });
});

describe('the wilayas and the ads of a product', () => {
  const rows = [
    figures('ad-1', { campaign: 'Winter', profit: 1_500, adCost: 2_000, placed: 4, delivered: 3 }),
    figures('ad-2', { profit: 300, placed: 1 }),
    OUTSIDE,
  ];

  it('tell the profit of a wilaya before ads', async () => {
    const service = new WilayaProfitsService(portsOver([figures('16', { profit: 800, delivered: 2 }), OUTSIDE]));

    expect(await service.list(SCOPE, '3', { ...DECEMBER, sort: 'profit' }, SEES)).toMatchObject({
      rows: [{ wilayaCode: '16', profitBeforeAds: 800, perDelivered: { state: 'known', amount: 400 } }],
      withoutOrder: { profit: -500, incomplete: true },
    });
    expect(await service.list(SCOPE, '3', { ...DECEMBER, sort: 'collected' }, BLIND)).toEqual({
      productName: 'Shirt',
      rows: [{ wilayaCode: '16', delivered: 2, deliveryRate: { percent: 100, of: 2, count: 2 }, collected: 0 }],
    });
  });

  it('tell what each order of an ad cost, and the most one may cost, rounded down', async () => {
    const service = new AdProfitsService(portsOver(rows));

    expect(await service.list(SCOPE, '3', DECEMBER, SEES)).toMatchObject({
      rows: [
        { adId: 'ad-1', campaign: 'Winter', orders: 4, adCost: 2_000, costPerOrder: 500, profitAfterAds: 1_500 },
        { adId: 'ad-2', campaign: null, orders: 1, adCost: null, costPerOrder: null, profitAfterAds: 300 },
      ],
      breakEven: Math.floor((1_500 + 2_000 + 300 - 500) / 5),
      withoutOrder: { profit: -700, incomplete: true },
    });
    expect(Object.keys(await service.list(SCOPE, '3', DECEMBER, BLIND))).toEqual([
      ...['productName', 'unlisted', 'rows'],
    ]);
  });

  it('list the ads with the most orders and the orders of none, and count the ads left out', async () => {
    const many = Array.from({ length: ADS_LISTED_MAX + 2 }, (_, at) => figures(`ad-${String(at)}`, { placed: 2 }));
    const service = new AdProfitsService(portsOver([...many, figures(null, { placed: 1 })]));

    const { rows: shown, unlisted } = await service.list(SCOPE, '3', DECEMBER, SEES);

    expect([shown.length, shown.at(-1)?.adId, unlisted]).toEqual([ADS_LISTED_MAX + 1, null, 2]);
  });

  it('let no order cost less than nothing, and say nothing while none was placed', async () => {
    const breakEvenOf = async (row: ViewFigures) =>
      (await new AdProfitsService(portsOver([row])).list(SCOPE, '3', DECEMBER, SEES)).breakEven;

    expect(await breakEvenOf(figures(null, { profit: -90, placed: 2 }))).toBe(0);
    expect(await breakEvenOf(figures(null, { profit: 90 }))).toBeNull();
  });

  it('are not found for a product the business does not have', async () => {
    const [ports, refusal] = [portsOver(rows), { code: 'finance.product-not-found' }];

    await expect(new AdProfitsService(ports).list(SCOPE, '404', DECEMBER, SEES)).rejects.toMatchObject(refusal);
    await expect(
      new WilayaProfitsService(ports).list(SCOPE, '404', { ...DECEMBER, sort: 'collected' }, SEES),
    ).rejects.toMatchObject(refusal);
  });
});
