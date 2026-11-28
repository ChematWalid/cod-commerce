import { z } from 'zod';
import { hasBidiControl, hasControlCharacter, hasLoneSurrogate } from '../text/control-characters';

/*
 * Free text of a public intake body. Postgres `text` and `jsonb` reject NUL, so one crafted body would fail the order,
 * hold, abandoned or visitor insert (and poison a spooled submit, D3424); the merchant also sees these strings as sent,
 * so bidi overrides would spoof what the dashboard shows (D3420).
 */

/** Options of {@link isSafeIntakeText}. */
export interface SafeIntakeTextOptions {
  /** Accept tab and line breaks, for multi-line fields such as an address or a note. */
  readonly allowLineBreaks?: boolean;
}

/** True when `value` holds no control (line breaks aside when allowed), bidi control or lone surrogate. */
export function isSafeIntakeText(value: string, options: SafeIntakeTextOptions = {}): boolean {
  return (
    !hasControlCharacter(value, { allowLineBreaks: options.allowLineBreaks ?? false }) &&
    !hasBidiControl(value) &&
    !hasLoneSurrogate(value)
  );
}

/** A trimmed, bounded string free of the characters {@link isSafeIntakeText} refuses. */
export function safeIntakeText(max: number, options: SafeIntakeTextOptions = {}): z.ZodString {
  return z
    .string()
    .trim()
    .max(max)
    .refine((value) => isSafeIntakeText(value, options));
}
