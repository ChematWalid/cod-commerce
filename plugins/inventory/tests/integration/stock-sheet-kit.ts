import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  type ObjectKey,
  spreadsheetFormats,
} from '@cod/plugin-catalog-import';
import {
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  type ImportFormat,
  INVENTORY_ROUTES as R,
  seenStockKeyOf,
  type StockSheetPreview,
  type StockSheetProblem,
  type StockSheetResult,
  type StockSheetUpload,
} from '@cod/shared';
import { expect } from 'vitest';
import { pathOf, type RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';

const READ_LIMITS = { maxRows: 5_000, deadlineAt: Number.MAX_SAFE_INTEGER, now: () => 0 };

export const seenIn = ({ etag, changes }: StockSheetPreview) => ({
  etag,
  seen: Object.fromEntries(changes.map(({ variantId, version }) => [seenStockKeyOf({ variantId }), version])),
});

export function stockSheetKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  let callers = 0;
  const fromItsOwnAddress = () => {
    callers += 1;
    return { 'x-forwarded-for': `198.51.${String(100 + Math.floor(callers / 250))}.${String(1 + (callers % 250))}` };
  };
  const post = (path: string, body: unknown = {}): Promise<RestAnswer> =>
    kit.api().rest('POST', path, body, fromItsOwnAddress());
  const storage = () => suite.app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE);
  const keyOf = (uploadUrl: string): ObjectKey =>
    new URL(uploadUrl).href.replace(/^memory:\/\/|\?.*$/gu, '') as ObjectKey;

  const answered = (answer: RestAnswer): unknown => {
    expect(answer.status, answer.text).toBe(200);
    return answer.body;
  };
  const askToUpload = (size: number, format: ImportFormat = 'csv'): Promise<RestAnswer> =>
    post(R.imports, { format, size, contentType: IMPORT_CONTENT_TYPE_OF_FORMAT[format] });
  const uploadedBytes = async (bytes: Uint8Array, format: ImportFormat = 'csv') => {
    const { importId, uploadUrl } = answered(await askToUpload(bytes.length, format)) as StockSheetUpload;
    const key = keyOf(uploadUrl);
    await storage().write(key, bytes, IMPORT_CONTENT_TYPE_OF_FORMAT[format]);
    return { importId, key };
  };
  const uploaded = (...rows: readonly string[]) => uploadedBytes(new TextEncoder().encode(rows.join('\n')));

  const askToPreview = (importId: string) => post(pathOf(R.previewImport, importId));
  const askToConfirm = (importId: string, body: unknown) => post(pathOf(R.confirmImport, importId), body);
  const previewed = async (importId: string) => answered(await askToPreview(importId)) as StockSheetPreview;
  const confirmed = async (importId: string, preview: StockSheetPreview) => {
    const total = { appliedCount: 0, unchangedCount: 0, problems: [] as StockSheetProblem[], requests: 0 };
    let after: number | null = 0;
    while (after !== null) {
      const body = { ...seenIn(preview), after };
      const part = answered(await askToConfirm(importId, body)) as StockSheetResult;
      total.appliedCount += part.appliedCount;
      total.unchangedCount += part.unchangedCount;
      total.problems.push(...part.problems);
      total.requests += 1;
      after = part.nextAfter;
    }
    return total;
  };

  const askToExport = (query = ''): Promise<Response> => {
    const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;
    return suite.environment.adminClient.fetch(`http://localhost:${String(port)}${R.export}${query}`, {
      headers: fromItsOwnAddress(),
    });
  };
  const exported = async (format: ImportFormat = 'csv') => {
    const response = await askToExport(`?format=${format}`);
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const { rows } = await spreadsheetFormats().get(format).reader.read(bytes, READ_LIMITS);
    return { response, bytes, rows: rows.map(({ cells }) => cells) };
  };

  return {
    ...{ storage, askToUpload, uploaded, uploadedBytes, askToPreview, askToConfirm },
    ...{ previewed, confirmed, askToExport, exported },
  };
}
