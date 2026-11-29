import { attributionSchema } from '@cod/shared';
import { deviceIdOf, VISITOR_KINDS, type VisitorHit, type VisitorKind } from './visitor';

/*
 * How a visitor hit travels in the beacon stream (D3417): flat string fields, short names, the time in epoch
 * milliseconds. Reading back re-checks every field, so an entry another writer left in the key is never trusted.
 */

const FIELD = {
  kind: 'k',
  businessId: 'b',
  storeId: 's',
  deviceId: 'd',
  path: 'p',
  referrer: 'r',
  attribution: 'a',
  occurredAt: 't',
} as const;

/** A decimal id, as tenancy's snowflakes are written. */
const DECIMAL_ID = /^[1-9]\d{0,19}$/;
/** A device id as the shared contract parsed it. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The stream fields of `hit`, as `XADD` takes them: name, value, name, value. */
export function visitorFieldsOf(hit: VisitorHit): string[] {
  const fields: [string, string][] = [
    [FIELD.kind, hit.kind],
    [FIELD.businessId, hit.businessId],
    [FIELD.storeId, hit.storeId],
    [FIELD.deviceId, hit.deviceId],
    [FIELD.path, hit.path],
    [FIELD.occurredAt, String(hit.occurredAt.getTime())],
  ];
  if (hit.referrer !== null) fields.push([FIELD.referrer, hit.referrer]);
  if (hit.attribution !== null) fields.push([FIELD.attribution, JSON.stringify(hit.attribution)]);
  return fields.flat();
}

/** Stream fields come as name, value pairs. */
const PAIR = 2;

function asRecord(fields: readonly string[]): Map<string, string> {
  const record = new Map<string, string>();
  for (let index = 0; index + 1 < fields.length; index += PAIR) {
    record.set(fields[index] ?? '', fields[index + 1] ?? '');
  }
  return record;
}

const isKind = (value: string | undefined): value is VisitorKind => VISITOR_KINDS.some((kind) => kind === value);

function attributionOf(text: string | undefined): VisitorHit['attribution'] {
  if (text === undefined) return null;
  try {
    const parsed = attributionSchema.safeParse(JSON.parse(text) as unknown);
    return parsed.success ? parsed.data : null;
  } catch (error: unknown) {
    // Text that is not JSON was not written by this codec: the hit keeps no attribution.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/** The identity fields of an entry: kind, business, store, device, path and time, each well formed. */
interface HitIdentity {
  readonly kind: string | undefined;
  readonly businessId: string;
  readonly storeId: string;
  readonly deviceId: string;
  readonly path: string;
  readonly at: number;
}

const isWellFormed = ({ kind, businessId, storeId, deviceId, path, at }: HitIdentity): boolean =>
  isKind(kind) &&
  DECIMAL_ID.test(businessId) &&
  DECIMAL_ID.test(storeId) &&
  UUID.test(deviceId) &&
  path !== '' &&
  Number.isSafeInteger(at) &&
  at > 0;

/** The hit behind an entry's fields, or `null` when a field is missing or malformed. */
export function visitorHitFromFields(fields: readonly string[]): VisitorHit | null {
  const record = asRecord(fields);
  const identity: HitIdentity = {
    kind: record.get(FIELD.kind),
    businessId: record.get(FIELD.businessId) ?? '',
    storeId: record.get(FIELD.storeId) ?? '',
    deviceId: record.get(FIELD.deviceId) ?? '',
    path: record.get(FIELD.path) ?? '',
    at: Number(record.get(FIELD.occurredAt)),
  };
  if (!isWellFormed(identity) || !isKind(identity.kind)) return null;
  const { kind, businessId, storeId, deviceId, path, at } = identity;
  return {
    kind,
    businessId,
    storeId,
    // An entry an earlier build wrote may hold an upper-case id: read it in the stored form (D3482).
    deviceId: deviceIdOf(deviceId),
    path,
    referrer: record.get(FIELD.referrer) ?? null,
    attribution: attributionOf(record.get(FIELD.attribution)),
    occurredAt: new Date(at),
  };
}
