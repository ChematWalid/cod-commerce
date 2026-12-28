import { describe, expect, it } from 'vitest';
import { calculateStudy, type StudyInputs, studyBodySchema, studyInputsSchema } from '../src';

const profitable: StudyInputs = {
  buyPrice: 1000,
  salePrice: 3000,
  packagingCost: 50,
  codFee: 0,
  returnFee: 200,
  deliveryFeeDifference: 0,
  fixedCostsPerDay: 1000,
  adBudgetPerDayUsd: 20,
  adCostPerOrderUsd: 1,
  usdRate: 250,
  confirmationRate: 50,
  deliveryRate: 60,
};

const study = (changes: Partial<StudyInputs> = {}) => calculateStudy({ ...profitable, ...changes });

describe('a product study', () => {
  it('works out a profitable day', () => {
    expect(study()).toEqual({
      ordersPerDay: 20,
      deliveredPerDay: 6,
      profitPerDay: 4700,
      profitPerOrder: 235,
      profitPerDelivered: 783,
      costPerDelivered: 2217,
      breakEvenAdCost: 445,
      breakEvenAdCostUsd: 1.78,
    });
  });

  it('works out a losing day when an order costs twice as much to get', () => {
    expect(study({ adCostPerOrderUsd: 2 })).toMatchObject({
      ordersPerDay: 10,
      deliveredPerDay: 3,
      profitPerDay: -650,
      profitPerOrder: -65,
      profitPerDelivered: -217,
      costPerDelivered: 3217,
      breakEvenAdCost: 445,
    });
  });

  it('leaves what cannot be worked out empty when nothing is delivered', () => {
    expect(study({ deliveryRate: 0 })).toEqual({
      ordersPerDay: 20,
      deliveredPerDay: 0,
      profitPerDay: -8500,
      profitPerOrder: -425,
      profitPerDelivered: null,
      costPerDelivered: null,
      breakEvenAdCost: null,
      breakEvenAdCostUsd: null,
    });
  });

  it('loses the ads and the fixed costs when nothing is confirmed', () => {
    expect(study({ confirmationRate: 0 })).toMatchObject({ profitPerDay: -6000, profitPerDelivered: null });
  });

  it('counts fees on delivered parcels, and the delivery fee difference with its sign', () => {
    expect(study({ codFee: 100 }).profitPerDay).toBe(4100);
    expect(study({ deliveryFeeDifference: -100 }).profitPerDay).toBe(4100);
    expect(study({ deliveryFeeDifference: 100 }).profitPerDay).toBe(5300);
  });

  it('keeps the whole margin as the break-even ad cost without fixed costs, even with no budget', () => {
    expect(study({ fixedCostsPerDay: 0 })).toMatchObject({ breakEvenAdCost: 535, breakEvenAdCostUsd: 2.14 });
    expect(study({ fixedCostsPerDay: 0, adBudgetPerDayUsd: 0 }).breakEvenAdCost).toBe(535);
  });

  it('has no orders without a budget', () => {
    expect(study({ adBudgetPerDayUsd: 0 })).toMatchObject({
      ordersPerDay: 0,
      profitPerDay: -1000,
      profitPerOrder: null,
      profitPerDelivered: null,
      breakEvenAdCost: null,
    });
  });

  it('has no break-even ad cost when the margin is exactly zero', () => {
    const zeroMargin = {
      buyPrice: 0,
      salePrice: 2800,
      packagingCost: 10,
      deliveryRate: 7,
      confirmationRate: 50,
      fixedCostsPerDay: 0,
    };
    expect(study(zeroMargin)).toMatchObject({ breakEvenAdCost: null, breakEvenAdCostUsd: null });
  });

  it('rounds an exact half dinar up', () => {
    const halfDinar = { buyPrice: 0, salePrice: 1150, packagingCost: 0, confirmationRate: 31, deliveryRate: 95 };
    expect(study(halfDinar).profitPerDay).toBe(712);
  });

  it('leaves a cost per delivered parcel too large to state exactly empty', () => {
    const almostNoOrders = {
      adBudgetPerDayUsd: 0.01,
      adCostPerOrderUsd: 100_000,
      confirmationRate: 0.01,
      deliveryRate: 0.01,
      fixedCostsPerDay: 10_000_000,
    };
    expect(study(almostNoOrders)).toMatchObject({
      deliveredPerDay: 0,
      profitPerDelivered: null,
      costPerDelivered: null,
    });
  });

  it('never answers NaN, Infinity or a negative zero at the edges of the accepted inputs', () => {
    const edges: Partial<StudyInputs>[] = [
      { confirmationRate: 0, deliveryRate: 0 },
      { confirmationRate: -0, deliveryRate: -0, adBudgetPerDayUsd: -0, fixedCostsPerDay: -0 },
      { confirmationRate: -0 },
      { adBudgetPerDayUsd: 100_000, adCostPerOrderUsd: 0.01, usdRate: 10_000, salePrice: 10_000_000 },
      { salePrice: 0, buyPrice: 0, packagingCost: 0, returnFee: 0, fixedCostsPerDay: 0, adBudgetPerDayUsd: 0 },
    ];
    for (const edge of edges) {
      for (const value of Object.values({ ...study(edge) })) {
        expect(value === null || (Math.abs(value) <= Number.MAX_SAFE_INTEGER && !Object.is(value, -0))).toBe(true);
      }
    }
  });
});

describe('the study inputs', () => {
  const refusedFields = (changes: object) =>
    studyInputsSchema.safeParse({ ...profitable, ...changes }).error?.issues.map((issue) => issue.path.join('.'));

  it('accept the scenario', () => {
    expect(studyInputsSchema.parse(profitable)).toEqual(profitable);
  });

  it.each([
    { confirmationRate: 101 },
    { deliveryRate: -1 },
    { buyPrice: -1 },
    { salePrice: 10.5 },
    { adCostPerOrderUsd: 0 },
    { usdRate: 0 },
    { adBudgetPerDayUsd: 1.234 },
    { returnFee: 10_000_001 },
  ])('refuse %o', (changes) => {
    expect(refusedFields(changes)).toEqual(Object.keys(changes));
  });

  it('refuse a name Postgres cannot store or a list would show scrambled', () => {
    for (const name of ['a\u0000b', 'a\nb', 'a\u202eb', 'a\ud800']) {
      expect(studyBodySchema.safeParse({ name, inputs: profitable }).success).toBe(false);
    }
  });

  it('need a name of 1 to 80 characters and nothing unknown', () => {
    expect(studyBodySchema.parse({ name: '  Lamp ', inputs: profitable }).name).toBe('Lamp');
    expect(studyBodySchema.safeParse({ name: ' ', inputs: profitable }).success).toBe(false);
    expect(studyBodySchema.safeParse({ name: 'x'.repeat(81), inputs: profitable }).success).toBe(false);
    expect(studyBodySchema.safeParse({ name: 'Lamp', inputs: profitable, businessId: '1' }).success).toBe(false);
  });
});
