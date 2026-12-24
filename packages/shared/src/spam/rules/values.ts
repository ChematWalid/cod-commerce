import { normalForMatch } from '../../collections/text-normal';
import { isSnowflake } from '../../ids/snowflake';
import { BUYER_PHONE_FORMAT, buyerPhoneSchema } from '../../phone/phone';
import { MASK_MARK } from '../phone-mask';
import { SPAM_RULE_LIMITS, type SpamRuleValueDescriptor } from './files';

/**
 * The stable codes of a refused rule, with `params` for the UI to fill its translated text. Never prose: the
 * dashboard translates by code.
 */
export const SPAM_RULE_ISSUES = {
  NAME_REQUIRED: 'spam.rule.name-required',
  NAME_TOO_LONG: 'spam.rule.name-too-long',
  NO_CONDITIONS: 'spam.rule.no-conditions',
  TOO_MANY_CONDITIONS: 'spam.rule.too-many-conditions',
  UNKNOWN_FIELD: 'spam.rule.unknown-field',
  FIELD_UNAVAILABLE: 'spam.rule.field-unavailable',
  FIELD_CANNOT_HOLD: 'spam.rule.field-cannot-hold',
  UNKNOWN_OP: 'spam.rule.unknown-op',
  INVALID_VALUE: 'spam.rule.invalid-value',
  EMPTY_LIST: 'spam.rule.empty-list',
  LIST_TOO_LONG: 'spam.rule.list-too-long',
  LIST_TOO_LARGE: 'spam.rule.list-too-large',
  /** The store's rules together would hold more list characters than `maxListCharsBusiness` (D4615). */
  LISTS_TOO_LARGE: 'spam.rule.lists-too-large',
  EMPTY_VALUE: 'spam.rule.empty-value',
  VALUE_TOO_SHORT: 'spam.rule.value-too-short',
  VALUE_TOO_LONG: 'spam.rule.value-too-long',
  DUPLICATE_VALUE: 'spam.rule.duplicate-value',
  INVALID_PHONE: 'spam.rule.invalid-phone',
  INVALID_PREFIX: 'spam.rule.invalid-prefix',
  OUT_OF_RANGE: 'spam.rule.out-of-range',
  RANGE_INVERTED: 'spam.rule.range-inverted',
  UNKNOWN_OPTION: 'spam.rule.unknown-option',
  UNKNOWN_WINDOW: 'spam.rule.unknown-window',
} as const;

/** One of the {@link SPAM_RULE_ISSUES} codes. */
export type SpamRuleIssueCode = (typeof SPAM_RULE_ISSUES)[keyof typeof SPAM_RULE_ISSUES];

/** A refusal of one value: a code and the numbers or names the message needs. */
export interface SpamRuleIssue {
  readonly code: SpamRuleIssueCode;
  readonly params?: Readonly<Record<string, number | string>>;
}

const { maxListValues, maxListChars, maxValueChars } = SPAM_RULE_LIMITS;
const issue = (code: SpamRuleIssueCode, params?: SpamRuleIssue['params']): SpamRuleIssue =>
  params === undefined ? { code } : { code, params };

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
/** An object value of a range (`min`, `max`) or a windowed count (`count`, `window`); its members are still unknown. */
const isRecord = (value: unknown): value is Partial<Record<'min' | 'max' | 'count' | 'window', unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const outside = (value: number, { min, max }: { min: number; max: number }): SpamRuleIssue | null =>
  value < min || value > max ? issue(SPAM_RULE_ISSUES.OUT_OF_RANGE, { min, max }) : null;

/** The list checks every list type shares: not empty, at most {@link maxListValues}, no two values the same. */
function listIssue(list: readonly unknown[], keys: readonly string[]): SpamRuleIssue | null {
  if (list.length === 0) return issue(SPAM_RULE_ISSUES.EMPTY_LIST);
  if (list.length > maxListValues) return issue(SPAM_RULE_ISSUES.LIST_TOO_LONG, { max: maxListValues });
  if (new Set(keys).size !== keys.length) return issue(SPAM_RULE_ISSUES.DUPLICATE_VALUE);
  return null;
}

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** A list over {@link maxListValues}, refused before any of its values is parsed. */
const tooLong = (list: readonly unknown[]): SpamRuleIssue | null =>
  list.length > maxListValues ? issue(SPAM_RULE_ISSUES.LIST_TOO_LONG, { max: maxListValues }) : null;

/**
 * Checks the list's size, then each text with `each`, then the list; texts are folded the way matching folds them.
 * The caps come first, so an oversized list costs no per-value work.
 */
function textListIssue(value: unknown, each: (text: string) => SpamRuleIssue | null): SpamRuleIssue | null {
  if (!isTextList(value)) return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  const texts = value;
  const size = tooLong(texts);
  if (size !== null) return size;
  const total = texts.reduce((sum, text) => sum + text.length, 0);
  if (total > maxListChars) return issue(SPAM_RULE_ISSUES.LIST_TOO_LARGE, { max: maxListChars });
  for (const text of texts) {
    const found = each(text);
    if (found !== null) return found;
  }
  return listIssue(texts, texts.map(normalForMatch));
}

const shapeIssue = (text: string): SpamRuleIssue | null => {
  if (normalForMatch(text) === '') return issue(SPAM_RULE_ISSUES.EMPTY_VALUE);
  if (text.includes(MASK_MARK)) return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  if (text.length > maxValueChars) return issue(SPAM_RULE_ISSUES.VALUE_TOO_LONG, { max: maxValueChars });
  return null;
};

function textIssue(value: unknown, minChars: number): SpamRuleIssue | null {
  return textListIssue(value, (text) => {
    const shape = shapeIssue(text);
    if (shape !== null) return shape;
    return normalForMatch(text).length < minChars ? issue(SPAM_RULE_ISSUES.VALUE_TOO_SHORT, { min: minChars }) : null;
  });
}

function phoneIssue(value: unknown): SpamRuleIssue | null {
  if (!isTextList(value)) return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  const size = tooLong(value);
  if (size !== null) return size;
  const numbers: string[] = [];
  for (const text of value) {
    const parsed = buyerPhoneSchema.safeParse(text);
    if (!parsed.success) return issue(SPAM_RULE_ISSUES.INVALID_PHONE);
    numbers.push(parsed.data);
  }
  return listIssue(numbers, numbers);
}

/** True when some mobile number, written `+213…`, `213…`, `00213…` or `0…`, starts with `prefix`. */
export function canStartAPhone(prefix: string): boolean {
  const { countryCode, trunkPrefix, mobilePrefixes } = BUYER_PHONE_FORMAT;
  return [`+${countryCode}`, countryCode, `00${countryCode}`, trunkPrefix]
    .flatMap((head) => mobilePrefixes.map((first) => head + first))
    .some((start) => start.startsWith(prefix) || prefix.startsWith(start));
}

/** Prefixes are digits, with an optional `+`; at least {@link SPAM_RULE_LIMITS.minPhonePrefix} of them. */
function prefixIssue(value: unknown): SpamRuleIssue | null {
  const { minPhonePrefix } = SPAM_RULE_LIMITS;
  return textListIssue(value, (text) => {
    if (!/^\+?\d+$/u.test(text)) return issue(SPAM_RULE_ISSUES.INVALID_PREFIX);
    if (text.length > maxValueChars) return issue(SPAM_RULE_ISSUES.VALUE_TOO_LONG, { max: maxValueChars });
    const digits = text.replace('+', '').length;
    if (digits < minPhonePrefix) return issue(SPAM_RULE_ISSUES.VALUE_TOO_SHORT, { min: minPhonePrefix });
    return canStartAPhone(text) ? null : issue(SPAM_RULE_ISSUES.INVALID_PREFIX);
  });
}

function provinceIssue(value: unknown, range: { min: number; max: number }): SpamRuleIssue | null {
  if (!Array.isArray(value) || !value.every(isInt)) return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  const numbers = value;
  for (const number of numbers) {
    const found = outside(number, range);
    if (found !== null) return found;
  }
  return listIssue(numbers, numbers.map(String));
}

function productIssue(value: unknown): SpamRuleIssue | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && isSnowflake(item))) {
    return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  }
  return listIssue(value, value);
}

function rangeIssue(value: unknown, bounds: { min: number; max: number }): SpamRuleIssue | null {
  if (!isRecord(value) || !isInt(value.min) || !isInt(value.max)) return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  const found = outside(value.min, bounds) ?? outside(value.max, bounds);
  if (found !== null) return found;
  return value.min > value.max ? issue(SPAM_RULE_ISSUES.RANGE_INVERTED) : null;
}

function optionsIssue(value: unknown, options: readonly string[]): SpamRuleIssue | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  }
  const unknown = value.find((item) => !options.includes(item));
  if (unknown !== undefined) return issue(SPAM_RULE_ISSUES.UNKNOWN_OPTION, { option: unknown });
  return listIssue(value, value);
}

function windowedIssue(value: unknown, descriptor: Extract<SpamRuleValueDescriptor, { type: 'windowed_count' }>) {
  if (!isRecord(value) || !isInt(value.count) || typeof value.window !== 'string') {
    return issue(SPAM_RULE_ISSUES.INVALID_VALUE);
  }
  if (!descriptor.windows.includes(value.window))
    return issue(SPAM_RULE_ISSUES.UNKNOWN_WINDOW, { window: value.window });
  return outside(value.count, descriptor);
}

type Descriptor<T extends SpamRuleValueDescriptor['type']> = Extract<SpamRuleValueDescriptor, { type: T }>;

/** One check per value type; the compiler fails here when `schema.json` gains a type nothing checks. */
const CHECKS: {
  [T in SpamRuleValueDescriptor['type']]: (value: unknown, descriptor: Descriptor<T>) => SpamRuleIssue | null;
} = {
  text_list: (value, { minChars }) => textIssue(value, SPAM_RULE_LIMITS[minChars]),
  phone_list: phoneIssue,
  phone_prefix_list: prefixIssue,
  province_list: provinceIssue,
  product_list: productIssue,
  int: (value, range) => (isInt(value) ? outside(value, range) : issue(SPAM_RULE_ISSUES.INVALID_VALUE)),
  int_range: rangeIssue,
  enum: (value, { options }) =>
    typeof value === 'string' && options.includes(value)
      ? null
      : issue(SPAM_RULE_ISSUES.UNKNOWN_OPTION, { option: String(value) }),
  enum_list: (value, { options }) => optionsIssue(value, options),
  windowed_count: windowedIssue,
  none: (value) => (value === undefined ? null : issue(SPAM_RULE_ISSUES.INVALID_VALUE)),
};

/** The first refusal of `value` against the value type `descriptor`, or `null` when it is fine. */
export function valueIssue(descriptor: SpamRuleValueDescriptor, value: unknown): SpamRuleIssue | null {
  const check = CHECKS[descriptor.type] as (
    value: unknown,
    descriptor: SpamRuleValueDescriptor,
  ) => SpamRuleIssue | null;
  return check(value, descriptor);
}
