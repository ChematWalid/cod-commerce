import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { DISPATCH_ROUTES as R } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import type { orderStockKit } from './order-stock-kit';

export function parcelDoubtKit(
  suite: IntakeSuite,
  dispatching: ReturnType<typeof dispatchKit>,
  kit: ReturnType<typeof orderStockKit>,
) {
  const { unconfirmed } = takeoverKit(suite, dispatching);

  const inDoubt = async (title: string, isAtCarrier = true) => {
    const { variantId, itemId } = await kit.counted(title);
    const lost = await unconfirmed(isAtCarrier, await kit.ordered(variantId, 2));
    return { ...lost, variantId, itemId };
  };
  const settle = ({ codOrderId }: ConfirmedOrder, body: object) =>
    dispatching.api().rest('POST', pathOf(R.settleDoubt, codOrderId), body);
  const takeOver = () => suite.app.get(ParcelTakeoverService).runDue();
  const forgetAnswer = (parcelId: string) =>
    dispatching.api().sql(`UPDATE parcel SET "neverSentAt" = NULL, "neverSentBy" = NULL WHERE id = $1`, [parcelId]);

  const nextCheck = async (parcelId: string): Promise<void> => {
    await dispatching
      .api()
      .sql('UPDATE parcel SET "lookupAt" = NULL, "nextAttemptAt" = NULL WHERE id = $1', [parcelId]);
    await takeOver();
  };

  return { inDoubt, settle, takeOver, nextCheck, forgetAnswer };
}

export const editedSinceKit =
  (
    orders: ReturnType<typeof orderEditKit>,
    kit: ReturnType<typeof orderStockKit>,
    { inDoubt, settle }: ReturnType<typeof parcelDoubtKit>,
  ) =>
  async (title: string) => {
    const sent = await inDoubt(`${title}, sent`);
    const other = await kit.counted(`${title}, edited to`);
    const { codOrderId } = sent.order;
    await settle(sent.order, { parcelId: sent.parcelId, answer: 'neverSent' });
    const body = await orders.bodyOf(codOrderId, [{ variantId: other.variantId, quantity: 1 }]);
    const { answer } = await orders.editAtPreview(codOrderId, body);
    expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
    return { ...sent, editedTo: other.variantId };
  };
