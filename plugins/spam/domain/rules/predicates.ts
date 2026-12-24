import {
  BUYER_PHONE_FORMAT,
  canStartAPhone,
  normalForMatch,
  normalizeBuyerPhone,
  type SpamRuleCondition,
} from '@cod/shared';
import type { RuleSubject } from './subject';
import type { VelocityRuleField } from './velocity-windows';

/** Whether `subject` meets one compiled condition. */
export type Matcher = (subject: RuleSubject) => boolean;

/**
 * Prepares a condition's `value` once (folded needles, parsed numbers, sets) and answers its {@link Matcher}, so a
 * backtest or a submit never redoes that work per order; a value of the wrong shape compiles to {@link NEVER}.
 */
type Compiler = (value: unknown) => Matcher;

const NEVER: Matcher = () => false;
const COMBINING_MARKS = /\p{M}/gu;
const WORD_SEPARATORS = /[^\p{L}\p{N}]+/u;

/** The collection-rule normal form (D2305) with Latin accents also dropped, so `Bâtiment` reads as `batiment`. */
const folded = (text: string): string =>
  normalForMatch(text).normalize('NFD').replace(COMBINING_MARKS, '').normalize('NFC');

/** The folded words of `text`, one space apart and padded, so a word search cannot match part of a word. */
const wordsOf = (text: string): string => ` ${folded(text).split(WORD_SEPARATORS).filter(Boolean).join(' ')} `;

const textsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const isRecord = (value: unknown): value is Partial<Record<'min' | 'max' | 'count' | 'window', unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Matches when the subject's text, read by `form`, holds one of the needles read the same way. */
const textHas =
  (read: (subject: RuleSubject) => string | null, form: (text: string) => string): Compiler =>
  (value) => {
    const needles = textsOf(value)
      .map(form)
      .filter((needle) => needle.trim() !== '');
    return (subject) => {
      const text = read(subject);
      if (text === null) return false;
      const haystack = form(text);
      return needles.some((needle) => haystack.includes(needle));
    };
  };

/** The ways a merchant may start a number: `+213555…`, `213555…`, `00213555…` and the local `0555…`. */
function spellingsOf(phoneE164: string): string[] {
  const { countryCode, trunkPrefix } = BUYER_PHONE_FORMAT;
  const international = phoneE164.slice(1);
  return [phoneE164, international, `00${international}`, `${trunkPrefix}${international.slice(countryCode.length)}`];
}

const phoneIn: Compiler = (value) => {
  const numbers = new Set(
    textsOf(value).flatMap((typed) => {
      const parsed = normalizeBuyerPhone(typed);
      return parsed.ok ? [parsed.e164] : [];
    }),
  );
  return ({ phoneE164 }) => numbers.has(phoneE164);
};

/**
 * A saved condition without the phone prefixes no number can start with. They never matched, and rules saved before
 * they were refused (issue 576) must keep their other prefixes working.
 */
export function withoutDeadPrefixes(condition: SpamRuleCondition | null): SpamRuleCondition | null {
  // Stored jsonb may hold anything: a `null` entry passes through, so the schema marks only its own rule invalid.
  if (condition?.op !== 'starts_with' || !Array.isArray(condition.value)) return condition;
  return { ...condition, value: textsOf(condition.value).filter(canStartAPhone) };
}

const phoneStartsWith: Compiler = (value) => {
  const prefixes = textsOf(value);
  return ({ phoneE164 }) => spellingsOf(phoneE164).some((spelling) => prefixes.some((p) => spelling.startsWith(p)));
};

const inList =
  (read: (subject: RuleSubject) => string | number | null): Compiler =>
  (value) => {
    if (!Array.isArray(value)) return NEVER;
    const listed = new Set<unknown>(value);
    return (subject) => {
      const fact = read(subject);
      return fact !== null && listed.has(fact);
    };
  };

const intCompare =
  (read: (subject: RuleSubject) => number | null, holds: (fact: number, bound: number) => boolean): Compiler =>
  (value) => {
    if (!isInt(value)) return NEVER;
    return (subject) => {
      const fact = read(subject);
      return fact !== null && holds(fact, value);
    };
  };

const between: Compiler = (value) => {
  if (!isRecord(value) || !isInt(value.min) || !isInt(value.max)) return NEVER;
  const { min, max } = value;
  return ({ quantity }) => quantity >= min && quantity <= max;
};

const windowed =
  (field: VelocityRuleField): Compiler =>
  (value) => {
    if (!isRecord(value) || !isInt(value.count) || typeof value.window !== 'string') return NEVER;
    const { count, window } = value;
    return ({ velocity }) => {
      const seen = velocity?.[field][window];
      return seen !== undefined && seen >= count;
    };
  };

/**
 * One compiler per available field and op of `schema.json` (D4602), keyed `field:op`; a new field or op is a new
 * entry here. A fact that is unknown (`null`) fails every condition (D4610 a).
 */
export const RULE_PREDICATES: Readonly<Record<string, Compiler>> = {
  'name:contains': textHas(({ name }) => name, folded),
  'name:contains_word': textHas(({ name }) => name, wordsOf),
  'address:contains': textHas(({ address }) => address, folded),
  'address:contains_word': textHas(({ address }) => address, wordsOf),
  'phone:in_list': phoneIn,
  'phone:starts_with': phoneStartsWith,
  'wilaya:in_list': inList(({ wilayaCode }) => wilayaCode),
  'quantity:gte': intCompare(
    ({ quantity }) => quantity,
    (fact, bound) => fact >= bound,
  ),
  'quantity:lte': intCompare(
    ({ quantity }) => quantity,
    (fact, bound) => fact <= bound,
  ),
  'quantity:between': between,
  'delivery:is':
    (value) =>
    ({ delivery }) =>
      delivery === value,
  'source:in_list': inList(({ source }) => source),
  'fill_time:lte': intCompare(
    ({ fillSeconds }) => fillSeconds,
    (fact, bound) => fact <= bound,
  ),
  'app:in_list': inList(({ app }) => app),
  'device_orders:gte': windowed('device_orders'),
  'device_phones:gte': windowed('device_phones'),
};

/** The matcher of `condition`; a field or op without a compiler (unavailable, unknown) never matches. */
export function compileCondition(condition: SpamRuleCondition): Matcher {
  const compile = RULE_PREDICATES[`${condition.field}:${condition.op}`];
  return compile === undefined ? NEVER : compile(condition.value);
}

/** True when `subject` meets `condition`; for one-off checks, a loop compiles once with {@link compileCondition}. */
export const conditionMatches = (condition: SpamRuleCondition, subject: RuleSubject): boolean =>
  compileCondition(condition)(subject);
