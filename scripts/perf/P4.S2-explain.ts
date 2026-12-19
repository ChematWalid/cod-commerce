// P4.S2 order list EXPLAIN evidence (Task 5, M6, D4215). On a throwaway database: migrate, drop the non-PK indexes of
// cod_order / cod_order_item, seed (scripts/perf/P4.S2-seed.sql), rebuild every index concurrently (timed), ANALYZE,
// then for each case build the list query through the real CodOrderListRepository, EXPLAIN (ANALYZE, BUFFERS) it once
// and time 20 list calls. Writes docs/evidence/P4.S2/explain/*.md; exits 1 when a case's p95 is >= 300 ms.
// The database is always dropped at the end. Run from the server package, under the heavy-jobs lock:
//
//   cd apps/server && flock -w 3600 /tmp/cod-heavy-jobs.lock node --env-file=.env --conditions=@cod/source \
//     -r ts-node/register/transpile-only ../../scripts/perf/P4.S2-explain.ts 1000000
/* global process, console */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { buildDbConfig } from '../../apps/server/src/config/db.config';
import { loadEnv } from '../../apps/server/src/config/env';
import { connectTo, createDatabase, dropDatabase } from '../../apps/server/tests/e2e/support/test-database';
import type { CodOrderListQuery, CodOrderListScope } from '../../plugins/order-intake/domain/cod-order-list';
import { listFilterOf } from '../../plugins/order-intake/domain/cod-order-list-filter';
import type { OperationContext } from '../../plugins/order-intake/domain/ports/operation-context.port';
import { CodOrderEntity } from '../../plugins/order-intake/infrastructure/cod-order.entity';
import { CodOrderItemEntity } from '../../plugins/order-intake/infrastructure/cod-order-item.entity';
import { CodOrderListRepository } from '../../plugins/order-intake/infrastructure/cod-order-list.repository';
import { TenantRepositoryFactory } from '../../plugins/tenancy/infrastructure/tenant-repository';

// This file lives outside every package, so libraries resolve from the server package, like its own code does.
const fromServer = createRequire(join(process.cwd(), 'package.json'));
const { DataSource } = fromServer('typeorm') as typeof import('typeorm');
const { orderListQuerySchema, ORDER_LIST_PAGE_SIZE } = fromServer('@cod/shared') as typeof import('@cod/shared');

const ROWS = Number(process.argv[2] ?? '1000000');
const DATABASE = `cod_p4s2_explain_${String(process.pid)}`;
const OUT = join(__dirname, '../../docs/evidence/P4.S2/explain');
const RUNS = 20;
const P95_BUDGET_MS = 300;
const TABLES = ['cod_order', 'cod_order_item'];
/** Business 1 holds stores 11 (60 % of all rows), 12 and 13 (seed). */
const BUSINESS = '1';
const STORES = ['11', '12', '13'];
const AGENT = '1003';
const DAY_MS = 86_400_000;

interface Case {
  readonly name: string;
  readonly params: Record<string, unknown>;
  readonly scope?: CodOrderListScope;
  readonly after?: { at: string; id: string };
}

/** The list cases: each filter alone, then the common pairs (plan Task 5). Values are seed rows. */
function casesOf(sample: { phone: string; number: string; cursor: { at: string; id: string } }): Case[] {
  const assigned: CodOrderListScope = { allStoreIds: [], assigned: { storeIds: STORES, administratorId: AGENT } };
  const ago = (days: number): string => new Date(Date.now() - days * DAY_MS).toISOString();
  return [
    { name: 'all', params: {} },
    { name: 'all-one-store', params: {}, scope: { allStoreIds: ['12'] } },
    { name: 'all-deep-page', params: {}, after: sample.cursor },
    { name: 'tab-to-confirm', params: { tab: 'to-confirm' } },
    { name: 'tab-callbacks', params: { tab: 'callbacks' } },
    { name: 'tab-ready', params: { tab: 'ready' } },
    { name: 'status-delivered', params: { statuses: 'delivered' } },
    { name: 'date-7d', params: { datePreset: '7d' } },
    { name: 'date-range-old', params: { from: ago(200), to: ago(170) } },
    { name: 'custom-status', params: { customStatusId: '11' } },
    { name: 'wilaya-16', params: { wilayaCodes: '16' } },
    { name: 'wilaya-58-rare', params: { wilayaCodes: '58' } },
    { name: 'product', params: { productId: '10007' } },
    { name: 'variant', params: { variantId: '20015' } },
    { name: 'assignee-none', params: { assignee: 'none' } },
    { name: 'assignee-agent', params: { assignee: AGENT } },
    { name: 'delivery-stopdesk', params: { deliveryType: 'stopdesk' } },
    { name: 'duplicates-only', params: { duplicates: 'only' } },
    { name: 'offer', params: { offerId: '105' } },
    { name: 'promo-code', params: { promoCode: 'promo7' } },
    { name: 'has-discount', params: { hasDiscount: 'true' } },
    { name: 'item-count-3', params: { itemCountMin: '3' } },
    { name: 'search-name', params: { q: 'benali' } },
    { name: 'search-product', params: { q: 'parfum oud' } },
    { name: 'search-no-match', params: { q: 'zqxjw' } },
    { name: 'search-phone', params: { q: sample.phone } },
    { name: 'search-number', params: { q: sample.number } },
    { name: 'pair-tab-date', params: { tab: 'to-confirm', datePreset: '24h' } },
    { name: 'pair-tab-wilaya', params: { tab: 'ready', wilayaCodes: '16' } },
    { name: 'pair-tab-search', params: { tab: 'to-confirm', q: 'karim' } },
    { name: 'pair-product-date', params: { productId: '10007', datePreset: '30d' } },
    { name: 'assigned-only', params: {}, scope: assigned },
    { name: 'assigned-only-to-confirm', params: { tab: 'to-confirm' }, scope: assigned },
  ];
}

const seconds = (from: number): string => ((performance.now() - from) / 1000).toFixed(1);
const p = (sorted: number[], q: number): number => sorted[Math.ceil(q * sorted.length) - 1] ?? Number.NaN;
const INDEX_USE = /(?:Index (?:Only )?Scan(?: Backward)? using|Bitmap Index Scan on) (\S+)/g;

async function main(): Promise<void> {
  const url = await createDatabase(DATABASE);
  const env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
  const report: string[] = [];
  try {
    const migrator = await new DataSource(buildDbConfig(env, 'migrate')).initialize();
    await migrator.runMigrations({ transaction: 'each' });
    await migrator.destroy();
    const client = await connectTo(url);
    const indexes = await client.query<{ name: string; def: string }>(
      `SELECT i.indexname AS name, i.indexdef AS def FROM pg_indexes i
        WHERE i.tablename = ANY($1) AND i.indexname NOT IN (SELECT conname FROM pg_constraint WHERE contype = 'p')`,
      [TABLES],
    );
    const fks = await client.query<{ name: string; tbl: string; def: string }>(
      `SELECT conname AS name, conrelid::regclass::text AS tbl, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE contype = 'f' AND conrelid::regclass::text = ANY($1)`,
      [TABLES],
    );
    for (const fk of fks.rows) await client.query(`ALTER TABLE ${fk.tbl} DROP CONSTRAINT "${fk.name}"`);
    for (const index of indexes.rows) await client.query(`DROP INDEX "${index.name}"`);
    let started = performance.now();
    await client.query(`SET cod.seed_rows = '${String(ROWS)}'`);
    await client.query(readFileSync(join(__dirname, 'P4.S2-seed.sql'), 'utf8'));
    const counts = await client.query<{ orders: string; items: string }>(
      'SELECT (SELECT count(*) FROM cod_order) AS orders, (SELECT count(*) FROM cod_order_item) AS items',
    );
    report.push(
      `- Seed: ${counts.rows[0]?.orders ?? '?'} orders, ${counts.rows[0]?.items ?? '?'} lines, loaded in ${seconds(started)} s (non-PK indexes and foreign keys dropped).`,
    );
    report.push('', '| Index (built `CONCURRENTLY` after the load) | Build s |', '|---|---|');
    for (const index of indexes.rows) {
      started = performance.now();
      await client.query(index.def.replace(/^CREATE (UNIQUE )?INDEX /, 'CREATE $1INDEX CONCURRENTLY '));
      report.push(`| \`${index.name}\` | ${seconds(started)} |`);
    }
    for (const fk of fks.rows) await client.query(`ALTER TABLE ${fk.tbl} ADD CONSTRAINT "${fk.name}" ${fk.def}`);
    started = performance.now();
    await client.query('ANALYZE cod_order; ANALYZE cod_order_item; ANALYZE order_counter');
    report.push('', `- ANALYZE: ${seconds(started)} s.`);
    const sample = await sampleOf(client);
    await client.end();
    const failures = await explainAll(
      url,
      casesOf(sample),
      report,
      indexes.rows.map((index) => index.name),
    );
    writeFileSync(join(OUT, 'README.md'), summaryOf(report));
    if (failures.length > 0) {
      console.error(`p95 >= ${String(P95_BUDGET_MS)} ms: ${failures.join(', ')}`);
      process.exitCode = 1;
    }
  } finally {
    await dropDatabase(DATABASE);
  }
}

/** A phone, an order number and a cursor ~180 days back, all of business 1's rows. */
async function sampleOf(client: Awaited<ReturnType<typeof connectTo>>) {
  const row = await client.query<{ phone: string; number: string; at: string; id: string }>(
    `SELECT "phoneE164" AS phone, "orderNumber" AS number, to_char("createdAt" AT TIME ZONE 'UTC',
       'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at, id::text AS id FROM cod_order
      WHERE "businessId" = 1 AND "createdAt" < now() - interval '180 days' ORDER BY "createdAt" DESC, id DESC LIMIT 1`,
  );
  const first = row.rows[0];
  if (first === undefined) throw new Error('The seed left business 1 without an old order');
  return { phone: first.phone, number: first.number, cursor: { at: first.at, id: first.id } };
}

async function explainAll(url: string, cases: Case[], report: string[], indexNames: string[]): Promise<string[]> {
  let captured: { sql: string; parameters: unknown[] } | undefined;
  const logger = {
    logQuery: (sql: string, parameters?: unknown[]) => {
      if (sql.startsWith('SELECT') && sql.includes('"cod_order"')) captured = { sql, parameters: parameters ?? [] };
    },
    logQueryError: (error: unknown) => console.error(error),
    logQuerySlow: () => undefined,
    logSchemaBuild: () => undefined,
    logMigration: () => undefined,
    log: () => undefined,
  };
  const source = await new DataSource({
    ...buildDbConfig(loadEnv({ ...process.env, DATABASE_URL: url }), 'api'),
    entities: [CodOrderEntity, CodOrderItemEntity],
    migrations: [],
    logging: true,
    logger,
  }).initialize();
  const connection = { getRepository: (_ctx: unknown, entity: never) => source.getRepository(entity) };
  const repository = new CodOrderListRepository(new TenantRepositoryFactory(connection as never));
  const ctx = {} as OperationContext;
  const failures: string[] = [];
  const used = new Map<string, string[]>();
  report.push('', '| Case | p50 ms | p95 ms | Indexes in the plan | Result |', '|---|---|---|---|---|');
  try {
    for (const item of cases) {
      const filter = listFilterOf(orderListQuerySchema.parse(item.params), { now: new Date(), administratorId: AGENT });
      const query: CodOrderListQuery = {
        businessId: BUSINESS,
        scope: item.scope ?? { allStoreIds: STORES },
        filter,
        after: item.after,
        limit: ORDER_LIST_PAGE_SIZE + 1,
      };
      await repository.list(ctx, query);
      if (captured === undefined) throw new Error(`No list query was captured for ${item.name}`);
      const { sql, parameters } = captured;
      const plan = (await source.query<{ 'QUERY PLAN': string }[]>(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, parameters))
        .map((line) => line['QUERY PLAN'])
        .join('\n');
      const timings: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        await repository.list(ctx, query);
        timings.push(performance.now() - started);
      }
      timings.sort((a, b) => a - b);
      const p95 = p(timings, 0.95);
      const names = [...new Set([...plan.matchAll(INDEX_USE)].map((match) => (match[1] ?? '').replaceAll('"', '')))];
      for (const name of names) used.set(name, [...(used.get(name) ?? []), item.name]);
      const verdict = p95 < P95_BUDGET_MS ? 'pass' : 'FAIL';
      if (verdict === 'FAIL') failures.push(item.name);
      report.push(
        `| [${item.name}](${item.name}.md) | ${p(timings, 0.5).toFixed(1)} | ${p95.toFixed(1)} | ${names.join(', ')} | ${verdict} |`,
      );
      writeFileSync(join(OUT, `${item.name}.md`), caseOf(item, sql, parameters, plan, timings, verdict));
    }
  } finally {
    await source.destroy();
  }
  report.push('', '| Index | Used by |', '|---|---|');
  for (const name of indexNames) report.push(`| \`${name}\` | ${(used.get(name) ?? ['(none)']).join(', ')} |`);
  return failures;
}

function caseOf(item: Case, sql: string, parameters: unknown[], plan: string, timings: number[], verdict: string) {
  return [
    `# ${item.name}`,
    '',
    `List query: \`${JSON.stringify(item.params)}\`${item.scope ? `, scope \`${JSON.stringify(item.scope)}\`` : ''}${item.after ? ', after a cursor ~180 days back' : ''}; business 1, page of ${String(ORDER_LIST_PAGE_SIZE + 1)}.`,
    '',
    `${String(RUNS)} timed list calls: p50 ${p(timings, 0.5).toFixed(1)} ms, p95 ${p(timings, 0.95).toFixed(1)} ms, max ${(timings.at(-1) ?? 0).toFixed(1)} ms (${verdict}, budget ${String(P95_BUDGET_MS)} ms).`,
    '',
    '```sql',
    sql,
    '-- parameters',
    JSON.stringify(parameters),
    '```',
    '',
    '```',
    plan,
    '```',
    '',
  ].join('\n');
}

function summaryOf(report: string[]): string {
  return [
    '# P4.S2 order list: indexes and EXPLAIN',
    '',
    `Generated by \`scripts/perf/P4.S2-explain.ts ${String(ROWS)}\` on ${new Date().toISOString()} (throwaway database, dropped after the run; synthetic data from \`scripts/perf/P4.S2-seed.sql\`). Each case builds its query through \`CodOrderListRepository\`, runs \`EXPLAIN (ANALYZE, BUFFERS)\` once, then times ${String(RUNS)} list calls; a p95 at or above ${String(P95_BUDGET_MS)} ms fails the run.`,
    '',
    ...report,
    '',
  ].join('\n');
}

mkdirSync(OUT, { recursive: true });
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
