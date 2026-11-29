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
  /** Buyer-typed text: remove bidi controls and read tabs as spaces instead of refusing them. */
  readonly buyerTyped?: boolean;
}

/** True when `value` holds no control (line breaks aside when allowed), bidi control or lone surrogate. */
export function isSafeIntakeText(value: string, options: SafeIntakeTextOptions = {}): boolean {
  return (
    !hasControlCharacter(value, { allowLineBreaks: options.allowLineBreaks ?? false }) &&
    !hasBidiControl(value) &&
    !hasLoneSurrogate(value)
  );
}

/**
 * `value` without bidi controls and with tabs read as spaces. Buyers paste names and addresses wrapped in FSI ... PDI
 * (Android) or RLE ... PDF (editors); they cannot see or delete these characters, so refusing them would lose the
 * order, while removing them still keeps spoofed text out of the dashboard (D3420).
 */
function withoutInvisibleFormatting(value: string): string {
  return Array.from(value)
    .filter((character) => !hasBidiControl(character))
    .map((character) => (character === '\t' ? ' ' : character))
    .join('');
}

/**
 * A trimmed, bounded string free of the characters {@link isSafeIntakeText} refuses. With `buyerTyped`, bidi controls
 * are removed and tabs become spaces first, so only NUL, other controls and lone surrogates refuse it.
 */
export function safeIntakeText(max: number, options: SafeIntakeTextOptions = {}): z.ZodString {
  return z
    .string()
    .overwrite((value) => (options.buyerTyped === true ? withoutInvisibleFormatting(value) : value))
    .trim()
    .max(max)
    .refine((value) => isSafeIntakeText(value, options));
}

/** `value` without the characters {@link isSafeIntakeText} refuses on one line. */
function withoutUnsafeCharacters(value: string): string {
  return Array.from(value)
    .filter((character) => isSafeIntakeText(character))
    .join('');
}

/** `value` trimmed and cut to `max` characters (never half a surrogate pair); blank reads as absent. */
function clippedOrAbsent(value: string, max: number): string | undefined {
  const clipped = Array.from(value.trim()).slice(0, max).join('').trim();
  return clipped === '' ? undefined : clipped;
}

/** The schema {@link lenientIntakeText} builds. */
export type LenientIntakeText = z.ZodCatch<
  z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string | undefined, string>>>
>;

/**
 * Optional text a public body carries but never depends on, such as attribution: merchants and ad platforms write it,
 * not the buyer, so a bad value must not lose the order (D3420). Unsafe characters are removed, the rest is trimmed and
 * clipped to `max` characters, and a blank or non-text value reads as absent; it never fails the parse.
 */
export function lenientIntakeText(max: number): LenientIntakeText {
  return z
    .string()
    .transform((value) => clippedOrAbsent(withoutUnsafeCharacters(value), max))
    .optional()
    .catch(undefined);
}
