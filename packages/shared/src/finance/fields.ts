import { z } from 'zod';
import { idempotencyKeySchema } from '../order-edit/edit';
import { hasControlCharacter } from '../text/control-characters';
import {
  EARLIEST_FINANCE_DAY,
  FINANCE_AMOUNT_MAX,
  FINANCE_NOTE_MAX,
  LEDGER_CURSOR_MAX_LENGTH,
  LEDGER_PAGE_MAX,
  LEDGER_PAGE_SIZE,
} from './limits';

export const once = { idempotencyKey: idempotencyKeySchema };

export const noteSchema = z
  .string()
  .trim()
  .min(1)
  .max(FINANCE_NOTE_MAX)
  .refine((note) => !hasControlCharacter(note, { allowLineBreaks: true }));

const EARLIEST_FINANCE_MONTH = EARLIEST_FINANCE_DAY.slice(0, 'YYYY-MM'.length);

export const daySchema = z.iso.date().refine((day) => day >= EARLIEST_FINANCE_DAY);
export const monthSchema = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)
  .refine((month) => month >= EARLIEST_FINANCE_MONTH);

/** When money moved, now at the latest. */
export const occurredAtSchema = z.iso.datetime({ offset: true });

export const amountSchema = z.int().min(1).max(FINANCE_AMOUNT_MAX);
export const signedAmountOrNoneSchema = z.int().min(-FINANCE_AMOUNT_MAX).max(FINANCE_AMOUNT_MAX);
export const signedAmountSchema = signedAmountOrNoneSchema.refine((amount) => amount !== 0);
export const amountOrNoneSchema = z.int().min(0).max(FINANCE_AMOUNT_MAX);

export const pageFields = {
  cursor: z.string().max(LEDGER_CURSOR_MAX_LENGTH).optional(),
  limit: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(LEDGER_PAGE_SIZE),
};
