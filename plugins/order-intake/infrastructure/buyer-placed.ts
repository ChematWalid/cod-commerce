import { IsNull } from 'typeorm';

export const buyerPlacedSql = (order: string): string => `${order}."foundParcelOfOrderId" IS NULL`;

export const BUYER_PLACED = { foundParcelOfOrderId: IsNull() };
