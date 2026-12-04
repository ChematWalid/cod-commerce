import { BUYER_PHONE_FORMAT, normalForMatch, normalizeBuyerPhone, type SpamRuleCondition } from '@cod/shared';
import type { RuleSubject } from './subject';
import type { VelocityRuleField } from './velocity-windows';

/** Whether `subject` meets a condition's `value`; a value of the wrong shape never matches. */
type Predicate = (subject: RuleSubject, value: unknown) => boolean;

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

function containsAny(text: string | null, value: unknown): boolean {
  if (text === null) return false;
  const haystack = folded(text);
  return textsOf(value).some((needle) => folded(needle) !== '' && haystack.includes(folded(needle)));
}

function containsWordAny(text: string | null, value: unknown): boolean {
  if (text === null) return false;
  const haystack = wordsOf(text);
  return textsOf(value).some((needle) => wordsOf(needle).trim() !== '' && haystack.includes(wordsOf(needle)));
}

/** The ways a merchant may start a number: `+213555…`, `213555…`, `00213555…` and the local `0555…`. */
function spellingsOf(phoneE164: string): string[] {
  const { countryCode, trunkPrefix } = BUYER_PHONE_FORMAT;
  const international = phoneE164.slice(1);
  return [phoneE164, international, `00${international}`, `${trunkPrefix}${international.slice(countryCode.length)}`];
}

const inList = (value: unknown, fact: string | number | null): boolean =>
  fact !== null && Array.isArray(value) && (value as unknown[]).includes(fact);

const windowed =
  (field: VelocityRuleField): Predicate =>
  ({ velocity }, value) => {
    if (velocity === null || !isRecord(value) || !isInt(value.count) || typeof value.window !== 'string') return false;
    const count = velocity[field][value.window];
    return count !== undefined && count >= value.count;
  };

/**
 * One predicate per available field and op of `schema.json` (D4602), keyed `field:op`; a new field or op is a new
 * entry here. A fact that is unknown (`null`) fails every predicate (D4610 a).
 */
export const RULE_PREDICATES: Readonly<Record<string, Predicate>> = {
  'name:contains': ({ name }, value) => containsAny(name, value),
  'name:contains_word': ({ name }, value) => containsWordAny(name, value),
  'address:contains': ({ address }, value) => containsAny(address, value),
  'address:contains_word': ({ address }, value) => containsWordAny(address, value),
  'phone:in_list': ({ phoneE164 }, value) =>
    textsOf(value).some((typed) => {
      const parsed = normalizeBuyerPhone(typed);
      return parsed.ok && parsed.e164 === phoneE164;
    }),
  'phone:starts_with': ({ phoneE164 }, value) => {
    const spellings = spellingsOf(phoneE164);
    return textsOf(value).some((prefix) => spellings.some((spelling) => spelling.startsWith(prefix)));
  },
  'wilaya:in_list': ({ wilayaCode }, value) => inList(value, wilayaCode),
  'quantity:gte': ({ quantity }, value) => isInt(value) && quantity >= value,
  'quantity:lte': ({ quantity }, value) => isInt(value) && quantity <= value,
  'quantity:between': ({ quantity }, value) =>
    isRecord(value) && isInt(value.min) && isInt(value.max) && quantity >= value.min && quantity <= value.max,
  'delivery:is': ({ delivery }, value) => delivery === value,
  'source:in_list': ({ source }, value) => inList(value, source),
  'fill_time:lte': ({ fillSeconds }, value) => fillSeconds !== null && isInt(value) && fillSeconds <= value,
  'app:in_list': ({ app }, value) => inList(value, app),
  'device_orders:gte': windowed('device_orders'),
  'device_phones:gte': windowed('device_phones'),
};

/** True when `subject` meets `condition`; a field or op without a predicate (unavailable, unknown) never matches. */
export function conditionMatches(condition: SpamRuleCondition, subject: RuleSubject): boolean {
  const predicate = RULE_PREDICATES[`${condition.field}:${condition.op}`];
  return predicate !== undefined && predicate(subject, condition.value);
}
