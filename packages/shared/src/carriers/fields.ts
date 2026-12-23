import { isCleanLine } from '../delivery/schema-parts';
import { idSchema } from '../ids/id-schema';
import { isWilayaCode } from '../wilayas/wilayas';

/** Where a connect form field is stored: `credential` in the encrypted secret store, `config` on the account row. */
export const CARRIER_FIELD_GROUPS = ['credential', 'config'] as const;
/** What a connect form field holds; the dashboard renders its input from it. */
export const CARRIER_FIELD_KINDS = ['text', 'secret', 'url', 'wilaya', 'member'] as const;

/** One input of a carrier's connect form (D5103). The adapter declares it; the server and the dashboard read it. */
export interface CarrierField {
  readonly key: string;
  /** Shown on the form; it comes with the adapter, so a new carrier needs no dashboard change. */
  readonly label: Readonly<Record<'ar' | 'en', string>>;
  /** A `secret` is always a `credential`; the registry refuses an adapter that says otherwise. */
  readonly group: (typeof CARRIER_FIELD_GROUPS)[number];
  /**
   * Any value that chooses the host the credentials are sent to must be `url` (a base URL, a subdomain, a region): only a
   * changed `url` makes the merchant type the credentials again. As `text`, a member who may edit an account but never
   * read its token could send it to a server of their own.
   */
  readonly kind: (typeof CARRIER_FIELD_KINDS)[number];
  readonly required: boolean;
  readonly maxLength: number;
  /** A regular expression source the whole value must match. */
  readonly pattern?: string;
  /**
   * A credential no request is sent with: it only signs the carrier's webhooks. Saving one is no new login, so it is
   * not checked with the carrier and an unanswered create stays with the login that made it.
   */
  readonly signsWebhooksOnly?: true;
}

/** Why a field's value is refused. */
export type CarrierFieldProblem = 'unknown' | 'required' | 'too_long' | 'format';

/** The values split by group, or every refused field by key; a value is never repeated back. */
export type CarrierFieldsResult =
  | { ok: true; credentials: Record<string, string>; config: Record<string, string> }
  | { ok: false; problems: { field: string; problem: CarrierFieldProblem }[] };

const PRIVATE_SUFFIXES = ['.local', '.internal', '.localhost'];
// `URL` rewrites decimal, hex, octal and short IPv4 spellings to this dotted form.
const IPV4 = /^\d+(\.\d+){3}$/;

/**
 * True for an `https` URL with a public host name and no credentials: no IP literal, `localhost`, `*.local`,
 * `*.internal` or single-label host. A syntax check only: the adapter's HTTP client must also refuse private
 * addresses after DNS resolution (and on every redirect), since a public name can resolve to one.
 */
export function isPublicHttpsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, username, password, hostname } = new URL(value);
  const host = hostname.replace(/\.+$/, '');
  if (protocol !== 'https:' || username !== '' || password !== '') return false;
  if (host.startsWith('[') || IPV4.test(host) || !host.includes('.')) return false;
  return !PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

const KIND_CHECKS: Partial<Record<CarrierField['kind'], (value: string) => boolean>> = {
  url: isPublicHttpsUrl,
  wilaya: isWilayaCode,
  member: (value) => idSchema.safeParse(value).success,
};

function problemOf(field: CarrierField, value: string): CarrierFieldProblem | null {
  // Length first: it bounds what the pattern runs on.
  if (value.length > field.maxLength) return 'too_long';
  if (!isCleanLine(value)) return 'format';
  if (KIND_CHECKS[field.kind]?.(value) === false) return 'format';
  if (field.pattern !== undefined && !new RegExp(`^(?:${field.pattern})$`, 'u').test(value)) return 'format';
  return null;
}

function fieldProblem(field: CarrierField, value: string, stored: ReadonlySet<string>): CarrierFieldProblem | null {
  if (value !== '') return problemOf(field, value);
  return field.required && !stored.has(field.key) ? 'required' : null;
}

/**
 * Checks typed values against a connect form (D5103). Values are trimmed and a blank one counts as absent. `stored`
 * names the fields already saved, which an edit may leave out. Whether a `member` is eligible is the server's check.
 */
export function validateCarrierFields(
  form: readonly CarrierField[],
  values: Readonly<Record<string, string>>,
  stored: ReadonlySet<string> = new Set(),
): CarrierFieldsResult {
  const known = new Set(form.map((field) => field.key));
  const problems: { field: string; problem: CarrierFieldProblem }[] = Object.keys(values)
    .filter((key) => !known.has(key))
    .map((field) => ({ field, problem: 'unknown' }));
  const given = new Map(Object.entries(values).map(([key, value]) => [key, value.trim()]));
  const accepted = { credential: [] as [string, string][], config: [] as [string, string][] };
  for (const field of form) {
    const value = given.get(field.key) ?? '';
    const problem = fieldProblem(field, value, stored);
    if (problem !== null) problems.push({ field: field.key, problem });
    else if (value !== '') accepted[field.group].push([field.key, value]);
  }
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    credentials: Object.fromEntries(accepted.credential),
    config: Object.fromEntries(accepted.config),
  };
}
