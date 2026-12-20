import { z } from 'zod';
import type { Attribution } from '../../intake/order-draft';
import { SPAM_RULE_SCHEMA } from './files';
import sourcesData from './source-data.json';

const SOURCE_OPTIONS = new Set(
  SPAM_RULE_SCHEMA.fields
    .filter(({ id }) => id === 'source')
    .flatMap(({ ops }) => ops.flatMap(({ value }) => (value.type === 'enum_list' ? value.options : []))),
);
const sourceValue = z.string().refine((value) => SOURCE_OPTIONS.has(value), 'not a source option of schema.json');

/** The shape `source-data.json` must have, every answer an option of the `source` field; checked when the module loads. */
const sourcesFileSchema = z.strictObject({
  direct: sourceValue,
  other: sourceValue,
  rows: z.array(z.strictObject({ pattern: z.string().min(1), value: sourceValue })),
});

const SOURCES = sourcesFileSchema.parse(sourcesData);
const MATCHERS = SOURCES.rows.map(({ pattern, value }) => ({ test: new RegExp(pattern, 'iu'), value }));

const sourceIn = (text: string | undefined): string | undefined =>
  text === undefined ? undefined : MATCHERS.find(({ test }) => test.test(text))?.value;

/**
 * Where a buyer came from, for the rule field `source` (D4602): the first `source-data.json` row matching the `utm_source`,
 * else the referrer; `direct` when the storefront captured no attribution at all, `other` when nothing matches.
 */
export function trafficSourceOf(attribution: Attribution | undefined): string {
  // A key can be present with no value: intake reads a blank or unsafe attribution value as absent.
  if (!Object.values(attribution ?? {}).some(Boolean)) return SOURCES.direct;
  return sourceIn(attribution?.utmSource) ?? sourceIn(attribution?.referrer) ?? SOURCES.other;
}
