export interface OpenShipment {
  readonly codOrderId: string | null;
  readonly orderNumber: string | null;
  readonly isBeingSent: boolean;
  readonly isInDoubt: boolean;
}
