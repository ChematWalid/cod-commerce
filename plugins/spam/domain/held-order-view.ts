import { type HeldOrderRecord, type HeldOrderView, maskPhone } from '@cod/shared';

/**
 * A held submit as the held list sends it: the buyer's name, phone, wilaya and commune, the lines, reasons and device.
 * The phone is masked unless `seesPhone` (D4510): the server masks, the dashboard never gets the full number.
 */
export function heldOrderViewOf(record: HeldOrderRecord, seesPhone: boolean): HeldOrderView {
  const { orderClient, orderItems } = record.draft;
  return {
    id: record.id,
    storeId: record.storeId,
    createdAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
    customer: {
      name: orderClient.name,
      phone: seesPhone ? orderClient.phone : maskPhone(orderClient.phone),
      provinceCode: orderClient.provinceCode,
      townOns: orderClient.townOns,
    },
    items: orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
    reasons: record.reasons,
    device: record.device,
  };
}
