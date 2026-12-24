import { toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierPriceSyncRegistry } from '../../application/carrier-price-sync.registry';
import { asOperationContext } from '../../domain/ports/operation-context';
import { FixedCarrierRates } from '../fakes/in-memory-fee-groups';

const CTX = asOperationContext({});
const SCOPE = { businessId: toBusinessId('1'), storeId: toStoreId('11') };
const CARRIER = toSnowflake('77');
const RATE = { provinceCode: '16', codeOns: null, home: 700, desk: 450 } as const;

describe('CarrierPriceSyncRegistry (D5116)', () => {
  it('gives no prices while nothing is registered, so a sync changes nothing', async () => {
    // Act
    const rates = await new CarrierPriceSyncRegistry().ratesFor(CTX, SCOPE, CARRIER);

    // Assert
    expect(rates).toBeNull();
  });

  it.each([
    ['none', null],
    ['an empty list', []],
    ['prices', [RATE]],
  ])('passes on what the registered port answers: %s', async (_label, answer) => {
    // Arrange
    const registry = new CarrierPriceSyncRegistry();
    const port = new FixedCarrierRates(answer);
    registry.register(port);

    // Act
    const rates = await registry.ratesFor(CTX, SCOPE, CARRIER);

    // Assert
    expect(rates).toEqual(answer);
    expect(port.asked).toEqual([CARRIER]);
  });

  it('holds no account while nothing is registered, then answers as the registered port does', async () => {
    // Arrange
    const registry = new CarrierPriceSyncRegistry();
    const port = new FixedCarrierRates(null);
    port.accounts.add(`${SCOPE.businessId}:${CARRIER}`);

    // Act
    const before = await registry.holdsAccount(CTX, SCOPE, CARRIER);
    registry.register(port);
    const after = await registry.holdsAccount(CTX, SCOPE, CARRIER);

    // Assert
    expect([before, after]).toEqual([false, true]);
    expect(port.held).toEqual([{ ctx: CTX, carrierId: CARRIER }]);
  });

  it('bills no volume while nothing is registered, then answers as the registered port does', async () => {
    // Arrange
    const registry = new CarrierPriceSyncRegistry();
    const port = new FixedCarrierRates(null);
    const rule = { allowanceKg: 5, cm3PerKg: 5000 };
    port.rules.set(`${SCOPE.businessId}:${CARRIER}`, rule);

    // Act
    const before = await registry.volumetricRuleOf(CTX, SCOPE, CARRIER);
    registry.register(port);
    const after = await registry.volumetricRuleOf(CTX, SCOPE, CARRIER);

    // Assert
    expect([before, after]).toEqual([null, rule]);
  });

  it('refuses a second port: one plugin routes every carrier', () => {
    // Arrange
    const registry = new CarrierPriceSyncRegistry();
    registry.register(new FixedCarrierRates(null));

    // Act
    const again = () => {
      registry.register(new FixedCarrierRates([]));
    };

    // Assert
    expect(again).toThrow(/already registered/);
  });
});
