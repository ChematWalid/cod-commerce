import { DELIVERY_PRICING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SaveFeeGroupService } from '../../application/save-fee-group.service';
import { asOperationContext } from '../../domain/ports/operation-context';
import { ctx, groupInput, STORE_A1, STORE_B1, world } from '../support/world';

describe('SaveFeeGroupService with a carrier (issue 622)', () => {
  const OWN = '7';
  const refusal = { code: C.CARRIER_NOT_FOUND };
  /** A world where business A holds the account {@link OWN}. */
  const carrierWorld = () => {
    const w = world();
    w.carrier.accounts.add(`${STORE_A1.businessId}:${OWN}`);
    return w;
  };

  it("stores one of the business's own accounts, on a new group and on an edited one", async () => {
    // Arrange
    const { saving } = carrierWorld();
    const plain = await saving.create(ctx, STORE_A1, groupInput());

    // Act
    const created = await saving.create(ctx, STORE_A1, groupInput({ carrierId: OWN }));
    const updated = await saving.update(ctx, STORE_A1, plain.id, groupInput({ carrierId: OWN }));

    // Assert
    expect([created.carrierId, updated.carrierId]).toEqual([OWN, OWN]);
  });

  it.each([
    ['unknown', STORE_A1, '8'],
    ["another business's", STORE_B1, OWN],
    ['malformed', STORE_A1, 'abc'],
  ])('refuses an %s account as not found and writes nothing', async (_label, scope, carrierId) => {
    // Arrange
    const { saving, reads } = carrierWorld();
    const group = await saving.create(ctx, scope, groupInput());
    const input = groupInput({ name: 'Refused', carrierId });

    // Act and Assert
    await expect(saving.create(ctx, scope, input)).rejects.toMatchObject(refusal);
    await expect(saving.update(ctx, scope, group.id, input)).rejects.toMatchObject(refusal);
    expect((await reads.list(ctx, scope, { skip: 0, take: 20 })).items).toEqual([group]);
  });

  it('asks only when the carrier changes: a group keeps an account deleted since, and may drop it', async () => {
    // Arrange
    const { saving, carrier } = carrierWorld();
    const group = await saving.create(ctx, STORE_A1, groupInput({ carrierId: OWN }));
    carrier.accounts.clear();
    carrier.held.length = 0;

    // Act
    const renamed = await saving.update(ctx, STORE_A1, group.id, groupInput({ name: 'Renamed', carrierId: OWN }));
    const dropped = await saving.update(ctx, STORE_A1, group.id, groupInput());

    // Assert
    expect(renamed).toMatchObject({ name: 'Renamed', carrierId: OWN });
    expect(dropped.carrierId).toBeNull();
    expect(carrier.held).toEqual([]);
  });

  it("drops the last carrier's prices when the carrier changes, and keeps what the merchant set", async () => {
    // Arrange
    const { saving, groups } = carrierWorld();
    const group = await saving.create(ctx, STORE_A1, groupInput({ carrierId: OWN }, null));
    const [adrar, ...others] = group.rates.map((row) => ({ ...row, baseHome: 600, baseDesk: 350 }));
    if (adrar === undefined) throw new Error('the group has no wilaya row');
    const rates = [{ ...adrar, overrideHome: 990 }, ...others];
    await groups.update(ctx, STORE_A1, group.id, { settings: group, rates });
    const town = { provinceCode: '16' as const, baseHome: 600, baseDesk: 350, overrideHome: null, overrideDesk: null };
    const inherits = { deliveryEnabled: null, deskEnabled: null };
    groups.seedCommuneRow(STORE_A1, group.id, { ...town, ...inherits, codeOns: 1601 });
    groups.seedCommuneRow(STORE_A1, group.id, { ...town, ...inherits, codeOns: 1652, overrideHome: 700 });
    const sent = groupInput({}, null).rates.map((rate) =>
      rate.provinceCode === '01' ? { ...rate, homePrice: 990 } : rate,
    );

    // Act
    const switched = await saving.update(ctx, STORE_A1, group.id, groupInput({ carrierId: null, rates: sent }));

    // Assert
    const rowOf = (code: string) => switched.rates.find((row) => row.provinceCode === code);
    expect(rowOf('16')).toMatchObject({ baseHome: 500, baseDesk: 400, overrideHome: null });
    expect(rowOf('01')).toMatchObject({ baseHome: 1100, baseDesk: 600, overrideHome: 990 });
    expect(switched.communeRates).toEqual([
      expect.objectContaining({ codeOns: 1652, baseHome: null, baseDesk: null, overrideHome: 700 }),
    ]);
  });

  it("holds the account in the save's own transaction", async () => {
    // Arrange
    const { ports, carrier } = carrierWorld();
    const tx = asOperationContext({ transaction: true });
    const saving = new SaveFeeGroupService(
      { ...ports, transaction: { run: (_ctx, _scope, work) => work(tx) } },
      carrier,
    );

    // Act
    const group = await saving.create(ctx, STORE_A1, groupInput());
    await saving.create(ctx, STORE_A1, groupInput({ carrierId: OWN }));
    await saving.update(ctx, STORE_A1, group.id, groupInput({ carrierId: OWN }));

    // Assert
    expect(carrier.held.map((asked) => asked.ctx === tx)).toEqual([true, true]);
  });
});
