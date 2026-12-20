import { z } from 'zod';
import { BUYER_PHONE_FORMAT } from '../phone/phone';
import type { HoldReason } from './gate';
import levelsData from './level-data.json';

/** The protection levels a store picks (D4505). */
export const SPAM_PROTECTION_LEVELS = ['off', 'standard', 'strict'] as const;

/** One of {@link SPAM_PROTECTION_LEVELS}. */
export type SpamLevel = (typeof SPAM_PROTECTION_LEVELS)[number];

const limitSchema = z.number().int().positive().nullable();

/** What one level holds; a `null` limit never holds, `0` distinct digits holds no phone. */
const levelThresholdsSchema = z.strictObject({
  testOrder: z.boolean(),
  junkPhoneMaxDistinctDigits: z.number().int().min(0),
  maxSubmissions24h: limitSchema,
  maxPhones24h: limitSchema,
  maxWilayas24h: limitSchema,
});

/** The thresholds of one {@link SpamLevel}. */
export type SpamLevelThresholds = z.output<typeof levelThresholdsSchema>;

/** The shape `level-data.json` must have; checked when the module loads, so a bad edit fails fast. */
const levelsFileSchema = z.strictObject({
  off: levelThresholdsSchema,
  standard: levelThresholdsSchema,
  strict: levelThresholdsSchema,
  defaults: z.strictObject({
    level: z.enum(SPAM_PROTECTION_LEVELS),
    summaryEnabled: z.boolean(),
    summaryTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
    timezone: z.string().min(1),
  }),
  duplicateWindowHours: z.number().int().min(1),
  testNameWords: z.array(z.string().min(1)).min(1),
});

const LEVELS_FILE = levelsFileSchema.parse(levelsData);

/** The thresholds per level, read from `level-data.json` (data over constants, D4505). */
export const SPAM_LEVELS: Readonly<Record<SpamLevel, SpamLevelThresholds>> = {
  off: LEVELS_FILE.off,
  standard: LEVELS_FILE.standard,
  strict: LEVELS_FILE.strict,
};

/** The spam settings of a store that saved none (D4505): level, daily summary on/off, its local time and zone. */
export const SPAM_SETTINGS_DEFAULTS: Readonly<z.output<typeof levelsFileSchema>['defaults']> = LEVELS_FILE.defaults;

/** Hours either side of an order within which a twin (same phone, same variant, pending) makes it a duplicate (D4512). */
export const SPAM_DUPLICATE_WINDOW_HOURS: number = LEVELS_FILE.duplicateWindowHours;

const TEST_NAME_WORDS: ReadonlySet<string> = new Set(LEVELS_FILE.testNameWords.map((word) => word.toLowerCase()));

/** True when one word of the buyer name is a test word ("test", "تجربة"…), whole words only. */
export function isTestName(name: string): boolean {
  return name
    .toLowerCase()
    .split(/\s+/u)
    .some((word) => TEST_NAME_WORDS.has(word));
}

/** How many different digits the number has after its country code: `+213555555555` has 1. */
export function distinctDigitsOf(phoneE164: string): number {
  const digits = phoneE164.replace(/^\+/u, '');
  const national = digits.startsWith(BUYER_PHONE_FORMAT.countryCode)
    ? digits.slice(BUYER_PHONE_FORMAT.countryCode.length)
    : digits;
  return new Set(national).size;
}

/** The facts the built-in reasons weigh for one submit: the buyer and its device's 24 h counts (D4503). */
export interface SpamSample {
  readonly name: string;
  readonly phoneE164: string;
  readonly submissions24h: number;
  readonly phones24h: number;
  readonly wilayas24h: number;
}

const over = (count: number, limit: number | null): boolean => limit !== null && count > limit;

/** The built-in reasons `level` holds `sample` for, in a stable order; empty when it is accepted. */
export function spamHoldsAt(level: SpamLevel, sample: SpamSample): HoldReason[] {
  const limits = SPAM_LEVELS[level];
  const reasons: HoldReason[] = [];
  if (limits.testOrder && isTestName(sample.name)) reasons.push({ code: 'TEST_ORDER' });
  const distinctDigits = distinctDigitsOf(sample.phoneE164);
  if (distinctDigits <= limits.junkPhoneMaxDistinctDigits) {
    reasons.push({ code: 'JUNK_PHONE', params: { distinctDigits } });
  }
  const { submissions24h, phones24h, wilayas24h } = sample;
  if (over(submissions24h, limits.maxSubmissions24h) || over(wilayas24h, limits.maxWilayas24h)) {
    reasons.push({ code: 'DEVICE_VELOCITY', params: { submissions24h, wilayas24h } });
  }
  if (over(phones24h, limits.maxPhones24h)) reasons.push({ code: 'PHONE_VELOCITY', params: { phones24h } });
  return reasons;
}
