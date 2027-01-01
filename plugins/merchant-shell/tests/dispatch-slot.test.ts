import { describe, expect, it } from 'vitest';
import {
  type CancelAnswers,
  CancelParcelQuestionSlot,
  DispatchDialogSlot,
  OrderParcelNoticeSlot,
  ParcelCheckNoticeSlot,
  registerDispatch,
  ShipmentCardSlot,
} from '../dashboard/registry/dispatch-slot';

const Dialog = (): null => null;
const ShipmentCard = (): null => null;
const OrderParcelNotice = (): null => null;
const ParcelCheckNotice = (): null => null;
const CancelParcelQuestion = (): null => null;
const screens = { Dialog, ShipmentCard, OrderParcelNotice, CancelParcelQuestion, ParcelCheckNotice };
const notice = { scope: null, orderId: '1', onDispatch: null, onChanged: () => undefined };
const check = { check: 'amountUnsure' } as const;
const question = {
  scope: null,
  orderId: '1',
  awaitsAnswer: null,
  children: ({ neverSentParcelIds }: CancelAnswers) => `cancel form of ${String(neverSentParcelIds.length)}`,
  onChanged: () => undefined,
  onClose: () => undefined,
};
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
    const slots = () => [
      DispatchDialogSlot(dialog),
      ShipmentCardSlot(card),
      OrderParcelNoticeSlot(notice),
      ParcelCheckNoticeSlot(check),
      CancelParcelQuestionSlot(question),
    ];
    const before = slots();
    registerDispatch(screens);
    const after = slots() as { type: unknown; props: unknown }[];

    // Assert
    expect(before).toEqual([null, null, null, null, 'cancel form of 0']);
    expect(after.map(({ type, props }) => [type, props])).toEqual([
      [Dialog, dialog],
      [ShipmentCard, card],
      [OrderParcelNotice, notice],
      [ParcelCheckNotice, check],
      [CancelParcelQuestion, question],
    ]);
    expect(() => {
      registerDispatch(screens);
    }).toThrow();
  });
});
