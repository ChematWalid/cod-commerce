import { describe, expect, it } from 'vitest';
import { BuyerBlockDialogSlot, registerBuyerBlockDialog } from '../dashboard/registry/buyer-block-slot';

const Dialog = (): null => null;
const props = { customerId: '7001', onClose: () => undefined };

describe('the buyer block dialog slot (#525)', () => {
  it('shows nothing until a dashboard registers its dialog, then that dialog with the props, once', () => {
    // Act
    const before = BuyerBlockDialogSlot(props);
    registerBuyerBlockDialog(Dialog);
    const after = BuyerBlockDialogSlot(props) as { type: unknown; props: unknown };

    // Assert
    expect(before).toBeNull();
    expect([after.type, after.props]).toEqual([Dialog, props]);
    expect(() => {
      registerBuyerBlockDialog(Dialog);
    }).toThrow();
  });
});
