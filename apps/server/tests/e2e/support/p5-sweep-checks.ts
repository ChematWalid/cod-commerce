import type { PermissionKey } from '@cod/shared';
import { expect } from 'vitest';
import type { Refusal, SweptCarrierRoute } from '../../isolation/carriers-sweep';
import type { Exchange, IsolationHttp } from '../../isolation/http';
import type { IntakeWorldPorts } from '../../isolation/intake-world';
import type { BusinessWorld } from '../../isolation/world';

/** Text no answer may carry: SQL, entity names, stacks (D2136). */
export const INTERNALS = [/\bselect\b.+\bfrom\b/i, /QueryFailedError/, /EntityNotFound/, /\bat .+\.(?:js|ts):\d+/];

export type Sql = <T>(statement: string, parameters?: unknown[]) => Promise<T>;

/** What one plugin's sweep brings to the shared world. */
export interface P5Sweep<Rows extends Record<keyof Rows, string>> {
  /** Names the database, the queues and the log of the suite. */
  readonly suite: string;
  readonly port: number;
  readonly sweep: readonly SweptCarrierRoute<Rows>[];
  /** Every permission a swept route asks for. */
  readonly grants: readonly PermissionKey[];
  /** With it, the sweep also runs as a first-store member holding these. */
  readonly assignedOnlyGrants?: readonly PermissionKey[];
  readonly unknownRows: Rows;
  /** Reads, with `$1` the two businesses, of every table a swept route could write. */
  readonly statements: Readonly<Record<string, string>>;
  readonly seed: (
    world: { app: ReturnType<IntakeWorldPorts['app']>; ports: IntakeWorldPorts; http: IsolationHttp; sql: Sql },
    business: BusinessWorld,
  ) => Promise<Rows>;
  readonly ownReads?: (of: { http: IsolationHttp; business: BusinessWorld; own: Rows; theirs: Rows }) => Promise<void>;
}

/** The victim's values in an answer that the request did not send. */
export function leaksIn<Rows extends Record<keyof Rows, string>>(answer: Exchange, theirs: Rows): string[] {
  const sent = `${answer.request.path} ${JSON.stringify(answer.request.body ?? null)}`;
  const text = JSON.stringify(answer.body);
  // Short ids are engine ids, which appear in any answer by chance.
  return Object.values<string>(theirs).filter(
    (value) => value.length >= 8 && text.includes(value) && !sent.includes(value),
  );
}

/** An answer is the refusal a route says it gives. */
export function expectRefusal(answer: Exchange, refusal: Refusal): void {
  const body = answer.body as {
    code?: string;
    results?: unknown[];
    items?: unknown[];
    preflightFailures?: { codOrderId: string; reason: string }[];
  };
  expect(answer.status, JSON.stringify(answer.body)).toBe(refusal.status);
  if ('code' in refusal) {
    if (refusal.status !== 403) expect(body.code).toBe(refusal.code);
    return;
  }
  if ('failedCode' in refusal) {
    expect(body.results).toEqual([expect.objectContaining({ status: 'failed', code: refusal.failedCode })]);
  } else if ('empty' in refusal) {
    expect(body.items ?? []).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(/"count":[1-9]/);
  } else if ('leftOut' in refusal) expect(body).toEqual([]);
  else expect(body.preflightFailures?.map(({ reason }) => reason)).toEqual(['notFound']);
}
