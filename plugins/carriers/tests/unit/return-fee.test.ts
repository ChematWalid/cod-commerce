import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierAdapterRegistry } from '../../application/adapter-registry';
import type { CarrierAccountRepository } from '../../infrastructure/carrier-account.repository';
import { CarrierShipments } from '../../infrastructure/carrier-shipments';

const SCOPE = { businessId: toBusinessId('9') };

const shipmentsOver = (account: object | null): CarrierShipments =>
  new CarrierShipments(
    { ofParcel: () => Promise.resolve(account) } as unknown as CarrierAccountRepository,
    {} as CarrierAdapterRegistry,
  );

describe('the fee an account charges for a returned parcel', () => {
  it.each([
    ['home', 350],
    ['desk', 250],
  ] as const)('is its own for a %s delivery, a deleted account included', async (deliveryType, fee) => {
    const shipments = shipmentsOver({ returnFeeHome: 350, returnFeeDesk: 250, deletedAt: new Date() });

    expect(await shipments.returnFeeOf(SCOPE, '8', deliveryType)).toBe(fee);
  });

  it('is null when the account names none, and 0 when it charges nothing', async () => {
    const shipments = shipmentsOver({ returnFeeHome: null, returnFeeDesk: 0, deletedAt: null });

    expect(await shipments.returnFeeOf(SCOPE, '8', 'home')).toBeNull();
    expect(await shipments.returnFeeOf(SCOPE, '8', 'desk')).toBe(0);
  });

  it("is null for an account the business doesn't have", async () => {
    expect(await shipmentsOver(null).returnFeeOf(SCOPE, '8', 'home')).toBeNull();
  });
});
