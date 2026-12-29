import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  type ObjectKey,
  spreadsheetFormats,
} from '@cod/plugin-catalog-import';
import type { INestApplication } from '@nestjs/common';
import { ExportActorAccess } from '../../infrastructure/export-actor-access';
import type { SettingsApiKit } from './settings-api-kit';

/** Copies one seeded `cod_order` row `$3` times, a second older each, with ids from `$2` (test SQL, no gate). */
const COPIES_SQL = `INSERT INTO cod_order
  SELECT (jsonb_populate_record(c, jsonb_build_object(
    'id', $2::bigint + n, 'orderId', $2::int + n, 'orderNumber', NULL, 'quoteHash', NULL,
    'createdAt', c."createdAt" - n * interval '1 second'))).*
  FROM cod_order c, generate_series(1, $3::int) AS n WHERE c.id = $1`;

const MEMORY_SCHEME = 'memory://';
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const READ_ROWS_MAX = 25_000;
const READ_DEADLINE_MS = 60_000;

/** Adds `count` copies of the order `codOrderId` to its store, ids from `firstId` (each run of copies its own range). */
export async function copiesOf(
  http: SettingsApiKit,
  codOrderId: string,
  firstId: number,
  count: number,
): Promise<void> {
  await http.sql(COPIES_SQL, [codOrderId, firstId, count]);
}

/** What the export worker answers when it asks whether an export's requester holds a key on every store. */
export const holdsInWorker = (
  app: INestApplication,
  ...asked: Parameters<ExportActorAccess['holdsOnEveryStore']>
): Promise<boolean> => app.get(ExportActorAccess).holdsOnEveryStore(...asked);

/** The key a `memory://` download link names. */
export const keyOf = (downloadUrl: string): string => downloadUrl.slice(MEMORY_SCHEME.length).split('?')[0] ?? '';

/** The rows of the export file a download link names, read back with catalog-import's own reader. */
export async function fileRowsOf(app: INestApplication, downloadUrl: string, format: string): Promise<string[][]> {
  const storage = app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE);
  const key = keyOf(downloadUrl) as ObjectKey;
  const head = await storage.head(key);
  if (head === null) throw new Error(`No export file at ${key}`);
  const bytes = await storage.read(key, { maxBytes: MAX_FILE_BYTES, ifMatch: head.etag });
  const limits = { maxRows: READ_ROWS_MAX, deadlineAt: Date.now() + READ_DEADLINE_MS, now: () => Date.now() };
  const read = await spreadsheetFormats().get(format).reader.read(bytes, limits);
  return read.rows.map((row) => [...row.cells]);
}
