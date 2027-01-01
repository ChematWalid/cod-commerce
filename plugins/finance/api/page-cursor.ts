import { idSchema } from '@cod/shared';
import { z } from 'zod';
import { FinanceInputInvalidError } from '../domain/errors';
import type { PagePosition, PageWindow } from '../domain/page';
import { parsed } from './finance-request';

const positionSchema = z.tuple([z.iso.datetime({ precision: 3 }), idSchema, z.boolean()]);

export const cursorOf = ({ occurredAt, id, isAhead = false }: PagePosition): string =>
  Buffer.from(JSON.stringify([occurredAt.toISOString(), id, isAhead])).toString('base64url');

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new FinanceInputInvalidError();
  }
}

function positionOf(cursor: string): PagePosition {
  const [occurredAt, id, isAhead] = parsed(positionSchema, jsonOf(Buffer.from(cursor, 'base64url').toString()));
  return { occurredAt: new Date(occurredAt), id, isAhead };
}

export const windowOf = ({ cursor, limit }: { readonly cursor?: string; readonly limit: number }): PageWindow => ({
  limit,
  after: cursor === undefined ? undefined : positionOf(cursor),
});

export const nextCursorOf = (next: PagePosition | null): string | null => (next === null ? null : cursorOf(next));
