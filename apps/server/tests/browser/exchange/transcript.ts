/** One request a live server answered, as it went over the wire. */
export interface Exchange {
  readonly method: string;
  readonly url: string;
  readonly requestHeaders: Readonly<Record<string, string>>;
  readonly requestBody: string | null;
  readonly status: number;
  readonly responseHeaders: Readonly<Record<string, string>>;
  readonly responseBody: string;
}

export const REDACTED = '[REDACTED]';

/** Headers whose value signs somebody in, names their store or guards a form (CLAUDE.md §3a.14). */
const SECRET_HEADERS = ['authorization', 'cookie', 'set-cookie', 'vendure-token', 'vendure-auth-token', 'x-csrf-token'];
/** Every other header is left out. */
const SHOWN_HEADERS = [...SECRET_HEADERS, 'content-type', 'idempotency-key'];
const SECRET_FIELD = /token|password|secret|cookie|csrf|session/i;

const headerLines = (headers: Readonly<Record<string, string>>): string[] =>
  Object.entries(headers)
    .map(([name, value]) => [name.toLowerCase(), value] as const)
    .filter(([name]) => SHOWN_HEADERS.includes(name))
    .map(([name, value]) => `${name}: ${SECRET_HEADERS.includes(name) ? REDACTED : value}`);

/** A JSON body with its secret fields redacted. Any other text is withheld whole: nothing says what it holds. */
export function redactedBody(text: string): string {
  if (text === '') return '';
  try {
    const redact = (key: string, value: unknown): unknown => (SECRET_FIELD.test(key) ? REDACTED : value);
    return JSON.stringify(JSON.parse(text), redact, 2);
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error;
    return '[a body that is not JSON, withheld]';
  }
}

/** One exchange as `docs/evidence/P5.S2/api` shows it: the request, then the answer, redacted. */
export function sectionOf(title: string, exchange: Exchange): string {
  const request = [`${exchange.method} ${exchange.url}`, ...headerLines(exchange.requestHeaders)];
  const answer = [`HTTP ${String(exchange.status)}`, ...headerLines(exchange.responseHeaders)];
  const sent = redactedBody(exchange.requestBody ?? '');
  if (sent !== '') request.push('', sent);
  const lines = [...request, '', ...answer, '', redactedBody(exchange.responseBody)];
  return [`### ${title}`, '', '```http', ...lines, '```'].join('\n');
}
