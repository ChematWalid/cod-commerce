import { describe, expect, it } from 'vitest';
import { DispatchDialogSlot, registerDispatch, ShipmentCardSlot } from '../dashboard/registry/dispatch-slot';

const Dialog = (): null => null;
const ShipmentCard = (): null => null;
const dialog = { scope: null, orderIds: ['1'], numbers: {}, onClose: () => undefined };
const card = {
  scope: null,
  orderId: '1',
  carrierAccountId: null,
  canChoose: true,
  cancelled: false,
  onChanged: () => undefined,
};

describe('the dispatch slots', () => {
  it('shows nothing until the carriers dashboard registers, then its screens with the props, once', () => {
    // Act
    const before = [DispatchDialogSlot(dialog), ShipmentCardSlot(card)];
    registerDispatch({ Dialog, ShipmentCard });
    const after = [DispatchDialogSlot(dialog), ShipmentCardSlot(card)] as { type: unknown; props: unknown }[];

    // Assert
    expect(before).toEqual([null, null]);
    expect(after.map(({ type, props }) => [type, props])).toEqual([
      [Dialog, dialog],
      [ShipmentCard, card],
    ]);
    expect(() => {
      registerDispatch({ Dialog, ShipmentCard });
    }).toThrow();
  });
});
