import type { CarrierChargeKind, CarrierChargeView, DeliveryType } from '@cod/shared';

export interface ChargeEntry extends Omit<CarrierChargeView, 'occurredAt'> {
  readonly carrierAccountId: string;
  readonly occurredAt: Date;
}

export interface NewCharge {
  readonly carrierAccountId: string;
  readonly kind: CarrierChargeKind;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly storeId?: string | null;
  readonly codOrderId?: string | null;
  readonly parcelId?: string | null;
  readonly collectionId?: string;
  readonly aboutEntryId?: string;
  readonly actorId?: number;
  readonly note?: string;
}

export interface OpenCharges {
  readonly amount: bigint;
  readonly entryCount: number;
}

export const NO_CHARGES: OpenCharges = { amount: 0n, entryCount: 0 };

export const PAYING_CHARGE_KINDS: readonly CarrierChargeKind[] = ['settled-by-collection', 'paid-in-cash'];

export interface ReturnedParcel {
  readonly endId: string;
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly carrierAccountId: string;
  readonly deliveryType: DeliveryType;
  readonly returnedAt: Date;
}

export const returnFeeKey = (endId: string): string => `fee:${endId}`;

export const chargedSoFar = (entries: readonly Pick<ChargeEntry, 'amount'>[]): number =>
  entries.reduce((sum, { amount }) => sum + amount, 0);
