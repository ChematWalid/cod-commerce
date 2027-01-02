export interface ShipmentState {
  readonly orderNumber: string | null;
  readonly isBeingSent: boolean;
  readonly isWaitingItsTurn: boolean;
  readonly isInDoubt: boolean;
}

export interface PackedParcel {
  readonly originId: string | null;
  readonly packedAt: Date;
  readonly company: string;
}

export interface OpenShipment extends ShipmentState {
  readonly fulfilmentId: string;
  readonly variantId: string;
  readonly units: number;
  readonly codOrderId: string | null;
  readonly parcel: PackedParcel | null;
}
