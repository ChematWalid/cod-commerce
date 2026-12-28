import type { z } from 'zod';
import { InventoryInputInvalidError } from '../domain/errors';

export function parsed<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body);
  if (!result.success) throw new InventoryInputInvalidError();
  return result.data;
}
