import {
  type CarrierFieldView,
  carrierFieldView,
  useSettledActiveChannel,
  useStoreCarriers,
} from '@cod/plugin-merchant-shell/shell-api';
import { VIEW_CARRIERS_KEY } from '../constants';

/** The business's carriers, read only for a holder of `delivery.carriers.view`. */
export function useCarriers(held: ReadonlySet<string>): CarrierFieldView {
  const { activeChannelId } = useSettledActiveChannel();
  const canView = held.has(VIEW_CARRIERS_KEY);
  return carrierFieldView(canView, useStoreCarriers(activeChannelId, canView));
}
