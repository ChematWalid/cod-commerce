import {
  createApiRequest,
  fetchForStore,
  readRequestToken,
  sendForStore,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import {
  type ConfirmStockSheetBody,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER as EXPORT_TRUNCATED_HEADER,
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  type ImportFormat,
  INVENTORY_ROUTES,
  type StockSheetPreview,
  type StockSheetResult,
  type StockSheetUpload,
} from '@cod/shared';
import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { detailsOf, InventoryApiError } from './model/errors';

export const inventoryRequest = createApiRequest(
  (status, code, body) => new InventoryApiError(status, code, detailsOf(body)),
);

export const routeOf = (route: string, id: string): string => route.replace(':id', id);

export interface Write {
  readonly path: string;
  readonly method?: 'POST' | 'PATCH';
  readonly body?: object;
  readonly idempotencyKey?: string;
}

export const writeFor = <T>(scope: StoreScope | null, { path, method = 'POST', ...more }: Write): Promise<T> =>
  sendForStore(scope?.channelToken ?? null, readRequestToken, () => inventoryRequest<T>(path, { method, ...more }));

class UploadRefusedError extends Error {
  constructor(status: number) {
    super(`The file storage answered ${String(status)}`);
    this.name = 'UploadRefusedError';
  }
}

async function putFile({ uploadUrl, method, headers }: StockSheetUpload, file: File): Promise<void> {
  const response = await fetch(uploadUrl, { method, headers, body: file });
  if (!response.ok) throw new UploadRefusedError(response.status);
}

export async function previewSheet(
  scope: StoreScope | null,
  file: File,
  format: ImportFormat,
): Promise<StockSheetPreview> {
  const body = { format, size: file.size, contentType: IMPORT_CONTENT_TYPE_OF_FORMAT[format] };
  const upload = await writeFor<StockSheetUpload>(scope, { path: INVENTORY_ROUTES.imports, body });
  await putFile(upload, file);
  return writeFor(scope, { path: routeOf(INVENTORY_ROUTES.previewImport, upload.importId) });
}

export const confirmSheet = (
  scope: StoreScope | null,
  importId: string,
  body: ConfirmStockSheetBody,
): Promise<StockSheetResult> => writeFor(scope, { path: routeOf(INVENTORY_ROUTES.confirmImport, importId), body });

export interface StockFile {
  readonly blob: Blob;
  readonly isCut: boolean;
}

export const exportStock = ({ channelToken }: StoreScope, format: ImportFormat): Promise<StockFile> =>
  fetchForStore(channelToken, readRequestToken, async () => {
    const response = await fetch(`${getApiBaseUrl()}${INVENTORY_ROUTES.export}?format=${format}`, {
      credentials: 'include',
      headers: { 'vendure-token': channelToken },
    });
    if (!response.ok) throw new InventoryApiError(response.status, undefined);
    return { blob: await response.blob(), isCut: response.headers.get(EXPORT_TRUNCATED_HEADER) === 'true' };
  });
