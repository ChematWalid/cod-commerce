import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { DISPATCH_ROUTES as R } from '@cod/shared';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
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

  return { inDoubt, settle, takeOver, forgetAnswer };
}
