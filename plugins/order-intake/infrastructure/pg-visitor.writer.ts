import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { VisitorRowWriterPort } from '../domain/ports/visitor.port';
import type { VisitorHit, VisitorSessionUpdate } from '../domain/visitor';
import { toRequestContext } from './request-context';
import { VisitorSessionEntity } from './visitor-session.entity';

/*
 * The two raw statements of the beacon flush (a `RAW_DATA_ACCESS_FILES` entry), each run once per business of a batch
 * and bound to that business: `TenantRepository.insert` cannot say `ON CONFLICT`, and the flush is at least once, so
 * both must be idempotent. Rows travel as arrays through `unnest`, one statement per business and table.
 */

/** Events of one business; an entry already written (same range key and stream id) is skipped. */
const INSERT_EVENTS_SQL =
  'INSERT INTO "visitor_event" ("businessId", "storeId", "occurredAt", "streamId", "kind", "deviceId", "path", ' +
  '"referrer", "attribution") SELECT $1, e."storeId", e."occurredAt", e."streamId", e."kind", e."deviceId", ' +
  'e."path", e."referrer", e."attribution" FROM unnest($2::bigint[], $3::timestamptz[], $4::text[], $5::text[], ' +
  '$6::uuid[], $7::text[], $8::text[], $9::jsonb[]) AS e("storeId", "occurredAt", "streamId", "kind", "deviceId", ' +
  '"path", "referrer", "attribution") ON CONFLICT ("occurredAt", "streamId") DO NOTHING';

/**
 * Sessions of one business: a new device is inserted; a known one only widens its first and last seen and keeps its
 * landing path, referrer and attribution unless it had none. A conflicting row discards the snowflake id it was given.
 */
const UPSERT_SESSIONS_SQL =
  'INSERT INTO "visitor_session" ("id", "businessId", "storeId", "deviceId", "firstSeenAt", "lastSeenAt", ' +
  '"landingPath", "referrer", "attribution") SELECT s."id", $1, s."storeId", s."deviceId", s."firstSeenAt", ' +
  's."lastSeenAt", s."landingPath", s."referrer", s."attribution" FROM unnest($2::bigint[], $3::bigint[], ' +
  '$4::uuid[], $5::timestamptz[], $6::timestamptz[], $7::text[], $8::text[], $9::jsonb[]) AS s("id", "storeId", ' +
  '"deviceId", "firstSeenAt", "lastSeenAt", "landingPath", "referrer", "attribution") ' +
  'ON CONFLICT ("businessId", "storeId", "deviceId") DO UPDATE SET ' +
  '"firstSeenAt" = LEAST("visitor_session"."firstSeenAt", EXCLUDED."firstSeenAt"), ' +
  '"lastSeenAt" = GREATEST("visitor_session"."lastSeenAt", EXCLUDED."lastSeenAt"), ' +
  '"referrer" = COALESCE("visitor_session"."referrer", EXCLUDED."referrer"), ' +
  '"attribution" = COALESCE("visitor_session"."attribution", EXCLUDED."attribution")';

/** `items` grouped by the business each belongs to. */
function byBusiness<T>(items: readonly T[], businessOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const businessId = businessOf(item);
    groups.set(businessId, [...(groups.get(businessId) ?? []), item]);
  }
  return groups;
}

const jsonOrNull = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));

/** {@link VisitorRowWriterPort} as one Postgres statement per business and table. */
@Injectable()
export class PgVisitorWriter implements VisitorRowWriterPort {
  constructor(
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  async insertEvents(ctx: OperationContext, visits: readonly { streamId: string; hit: VisitorHit }[]): Promise<void> {
    for (const [businessId, group] of byBusiness(visits, (visit) => visit.hit.businessId)) {
      await this.run(ctx, INSERT_EVENTS_SQL, [
        businessId,
        group.map(({ hit }) => hit.storeId),
        group.map(({ hit }) => hit.occurredAt),
        group.map(({ streamId }) => streamId),
        group.map(({ hit }) => hit.kind),
        group.map(({ hit }) => hit.deviceId),
        group.map(({ hit }) => hit.path),
        group.map(({ hit }) => hit.referrer),
        group.map(({ hit }) => jsonOrNull(hit.attribution)),
      ]);
    }
  }

  async upsertSessions(ctx: OperationContext, sessions: readonly VisitorSessionUpdate[]): Promise<void> {
    for (const [businessId, group] of byBusiness(sessions, (session) => session.businessId)) {
      await this.run(ctx, UPSERT_SESSIONS_SQL, [
        businessId,
        group.map(() => this.ids.next()),
        group.map((session) => session.storeId),
        group.map((session) => session.deviceId),
        group.map((session) => session.firstSeenAt),
        group.map((session) => session.lastSeenAt),
        group.map((session) => session.landingPath),
        group.map((session) => session.referrer),
        group.map((session) => jsonOrNull(session.attribution)),
      ]);
    }
  }

  private async run(ctx: OperationContext, statement: string, parameters: readonly unknown[]): Promise<void> {
    await this.connection.getRepository(toRequestContext(ctx), VisitorSessionEntity).query(statement, [...parameters]);
  }
}
