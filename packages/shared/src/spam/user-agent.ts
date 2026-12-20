import { z } from 'zod';
import userAgentData from './user-agent-data.json';

/** What a user agent says about the device (D4502): os, browser, in-app browser (`browser` when none) and form. */
export interface DeviceOfUserAgent {
  readonly os: string;
  readonly browser: string;
  readonly inApp: string;
  readonly deviceType: string;
}

type Field = keyof DeviceOfUserAgent;

/** One row: the first row whose pattern matches the user agent gives the field its value. */
const rowsSchema = z.array(z.strictObject({ pattern: z.string().min(1), value: z.string().min(1) }));

/** The shape `user-agent-data.json` must have; checked when the module loads, so a bad edit fails fast. */
const userAgentTableSchema = z.strictObject({
  fallback: z.strictObject({ os: z.string(), browser: z.string(), inApp: z.string(), deviceType: z.string() }),
  os: rowsSchema,
  browser: rowsSchema,
  inApp: rowsSchema,
  deviceType: rowsSchema,
});

const TABLE = userAgentTableSchema.parse(userAgentData);

const matchersOf = (field: Field) =>
  TABLE[field].map(({ pattern, value }) => ({ test: new RegExp(pattern, 'u'), value }));

const MATCHERS = {
  os: matchersOf('os'),
  browser: matchersOf('browser'),
  inApp: matchersOf('inApp'),
  deviceType: matchersOf('deviceType'),
} satisfies Record<Field, unknown>;

/**
 * Reads a user agent through the `user-agent-data.json` table, ordered rows per field, first match wins; a missing or
 * unknown agent reads as the table's fallback. shortcut: a small table goes stale as agents change, swap for a
 * maintained parser when held-device labels show `other` often.
 */
export function deviceOfUserAgent(userAgent: string | undefined): DeviceOfUserAgent {
  const agent = userAgent ?? '';
  const valueOf = (field: Field): string =>
    MATCHERS[field].find(({ test }) => test.test(agent))?.value ?? TABLE.fallback[field];
  return { os: valueOf('os'), browser: valueOf('browser'), inApp: valueOf('inApp'), deviceType: valueOf('deviceType') };
}
