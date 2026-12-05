import { SPAM_LEVELS, SPAM_RULE_LIMITS, SPAM_RULE_SCHEMA } from '@cod/shared';
import { VELOCITY_WINDOW_MS } from '../constants';
import type { VelocityCounts } from '../held-device';

/** The rule fields device velocity answers: a device's submits and its distinct numbers (D4602). */
export const VELOCITY_RULE_FIELDS = ['device_orders', 'device_phones'] as const;

/** One of {@link VELOCITY_RULE_FIELDS}. */
export type VelocityRuleField = (typeof VELOCITY_RULE_FIELDS)[number];

/** Counts per rule window id (`1h`, `24h`…), this submit included. */
export type WindowCounts = Readonly<Record<string, number>>;

/** A device's counts per velocity rule field and window (D4604). */
export type RuleVelocity = Readonly<Record<VelocityRuleField, WindowCounts>>;

/** What velocity answers for one submit: the built-in 24 h counts (D4503) and the rule windows (D4604). */
export interface DeviceVelocity {
  readonly counts: VelocityCounts;
  readonly windows: RuleVelocity;
}

/** The length of the window `id` in `limits.json`; throws at load when `schema.json` names one it lacks. */
function windowMsOf(id: string): number {
  const ms = SPAM_RULE_LIMITS.windowsMs[id];
  if (ms === undefined) throw new Error(`limits.json has no velocity window "${id}"`);
  return ms;
}

/** Every window a velocity rule may name, from `schema.json`, with its length from `limits.json`. */
export const VELOCITY_RULE_WINDOWS: readonly { readonly id: string; readonly ms: number }[] = [
  ...new Set(
    SPAM_RULE_SCHEMA.fields
      .filter(({ id }) => (VELOCITY_RULE_FIELDS as readonly string[]).includes(id))
      .flatMap(({ ops }) => ops.flatMap(({ value }) => (value.type === 'windowed_count' ? value.windows : []))),
  ),
].map((id) => ({ id, ms: windowMsOf(id) }));

/** How long a device's submits are kept: the longest rule window, never under the built-in 24 h (D4604, 7 days). */
export const VELOCITY_RETENTION_MS = Math.max(VELOCITY_WINDOW_MS, ...VELOCITY_RULE_WINDOWS.map(({ ms }) => ms));

const ruleCountMaxes = SPAM_RULE_SCHEMA.fields
  .filter(({ id }) => (VELOCITY_RULE_FIELDS as readonly string[]).includes(id))
  .flatMap(({ ops }) => ops.flatMap(({ value }) => (value.type === 'windowed_count' ? [value.max] : [])));

/** A built-in limit holds above it (`count > limit`), so it needs one more member than the limit to tell. */
const builtInNeeds = Object.values(SPAM_LEVELS)
  .flatMap(({ maxSubmissions24h, maxPhones24h, maxWilayas24h }) => [maxSubmissions24h, maxPhones24h, maxWilayas24h])
  .flatMap((limit) => (limit === null ? [] : [limit + 1]));

/**
 * The most members a device's set keeps, newest first (D4613): the largest count a rule can ask for and every built-in
 * limit plus one, so a flood device costs bounded memory while every comparison still decides the same. A count is
 * therefore never shown above this.
 */
export const VELOCITY_MAX_KEPT = Math.max(...ruleCountMaxes, ...builtInNeeds);
