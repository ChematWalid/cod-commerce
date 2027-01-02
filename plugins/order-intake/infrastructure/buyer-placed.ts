import { IsNull, Not } from 'typeorm';

export const buyerPlacedSql = (order: string): string => `${order}."foundParcelOfOrderId" IS NULL`;

export const BUYER_PLACED = { foundParcelOfOrderId: IsNull() };

export const MADE_FOR_PARCEL = { foundParcelOfOrderId: Not(IsNull()) };
