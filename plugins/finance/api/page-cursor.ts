import { idSchema } from '@cod/shared';
import { z } from 'zod';
import { FinanceInputInvalidError } from '../domain/errors';
import type { PagePosition, PageWindow } from '../domain/page';
import { parsed } from './finance-request';

const positionSchema = z.tuple([z.iso.datetime({ precision: 3 }), idSchema, z.boolean()]);

export const cursorOfParts = (parts: readonly unknown[]): string =>
  Buffer.from(JSON.stringify(parts)).toString('base64url');

export const cursorOf = ({ occurredAt, id, isAhead = false }: PagePosition): string =>
  cursorOfParts([occurredAt.toISOString(), id, isAhead]);

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new FinanceInputInvalidError();
  }
}

export const partsOfCursor = <S extends z.ZodType>(schema: S, cursor: string): z.output<S> =>
  parsed(schema, jsonOf(Buffer.from(cursor, 'base64url').toString()));

function positionOf(cursor: string): PagePosition {
  const [occurredAt, id, isAhead] = partsOfCursor(positionSchema, cursor);
  return { occurredAt: new Date(occurredAt), id, isAhead };
}

export const windowOf = ({ cursor, limit }: { readonly cursor?: string; readonly limit: number }): PageWindow => ({
  limit,
  after: cursor === undefined ? undefined : positionOf(cursor),
});

export const nextCursorOf = (next: PagePosition | null): string | null => (next === null ? null : cursorOf(next));
