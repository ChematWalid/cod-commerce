import type { OpenShipment } from '../../domain/open-shipment';
import type { OpenShipments } from '../../domain/ports/stock-desk.port';

export const openShipment = (more: Partial<OpenShipment> = {}): OpenShipment => ({
  ...{ fulfilmentId: '81', variantId: '42', units: 2, codOrderId: '70', orderNumber: '1001' },
  ...{ isBeingSent: false, isWaitingItsTurn: false, isInDoubt: false },
  parcel: { originId: null, packedAt: new Date('2027-01-01T09:00:00Z'), company: 'Express' },
  ...more,
});

export const shipmentsAmong = (
  rows: readonly OpenShipment[],
  leftMeanwhile: readonly OpenShipment[] = [],
): OpenShipments => ({
  openOrAnswered: (_scope, _storeIds, ids, answeredIds = []) =>
    Promise.resolve([
      ...rows.filter(({ variantId }) => ids.includes(variantId)),
      ...leftMeanwhile.filter(({ fulfilmentId }) => answeredIds.includes(fulfilmentId)),
    ]),
});
