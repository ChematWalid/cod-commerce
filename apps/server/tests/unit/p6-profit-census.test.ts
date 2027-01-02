import { ProfitPlugin } from '@cod/plugin-profit';
import { vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { declaredPermissionsOf, declaredRoutesOf } from '../isolation/plugin-census';
import { PROFIT_SWEEP } from '../isolation/profit-operations';

describe('the profit isolation sweep', () => {
  it('has one entry for every REST route the plugin declares, each with a foreign probe', () => {
    expect(PROFIT_SWEEP.map(sweptKey).sort()).toEqual(declaredRoutesOf(ProfitPlugin).sort());
    expect(PROFIT_SWEEP.filter(({ foreign }) => foreign.length === 0)).toEqual([]);
  });

  it('meets routes that all ask for the key of the profit report', () => {
    const key = [vendurePermissionName('finance.profit.view')];

    expect(declaredPermissionsOf(ProfitPlugin)).toEqual({
      ...{ 'GET /finance/pnl': key, 'GET /finance/health': key, 'GET /finance/pnl/changes': key },
      ...{
        'GET /finance/products': key,
        'GET /finance/products/:id/wilayas': key,
        'GET /finance/products/:id/ads': key,
      },
    });
  });
});
