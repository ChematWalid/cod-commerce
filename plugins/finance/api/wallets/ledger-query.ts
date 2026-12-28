import { BUSINESS_TIME_ZONE, dayRangeIn, idSchema, ledgerQuerySchema } from '@cod/shared';
import { z } from 'zod';
import { FinanceInputInvalidError } from '../../domain/errors';
import type { LedgerFilter, LedgerPosition, LedgerWindow } from '../../domain/ports/ledger-reads.port';
import { parsed } from '../finance-request';

const positionSchema = z.tuple([z.iso.datetime({ precision: 3 }), idSchema]);

export const cursorOf = ({ occurredAt, id }: LedgerPosition): string =>
  Buffer.from(JSON.stringify([occurredAt.toISOString(), id])).toString('base64url');

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new FinanceInputInvalidError();
  }
}

function positionOf(cursor: string): LedgerPosition {
  const [occurredAt, id] = parsed(positionSchema, jsonOf(Buffer.from(cursor, 'base64url').toString()));
  return { occurredAt: new Date(occurredAt), id };
}

export function ledgerQueryOf(query: unknown): { filter: LedgerFilter; window: LedgerWindow } {
  const { from, to, cursor, limit, ...filter } = parsed(ledgerQuerySchema, query);
  return {
    filter: { ...filter, ...dayRangeIn(from, to, BUSINESS_TIME_ZONE) },
    window: { limit, after: cursor === undefined ? undefined : positionOf(cursor) },
  };
}
