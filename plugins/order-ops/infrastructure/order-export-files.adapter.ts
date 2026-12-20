import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  exportFileKey,
  type ObjectKey,
  spreadsheetFormats,
} from '@cod/plugin-catalog-import';
import { type ImportFormat, ORDER_EXPORT_DOWNLOAD_TTL_SECONDS, toStoreId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import type { OrderExportCell } from '../domain/order-export';
import type { OrderExportFile, OrderExportFileRef, OrderExportFilesPort } from '../domain/ports/order-export.port';

type Ctx = ExportContext<RequestContext>;

/** `exports/b/<business>/s/<store>/exports/<exportId>/file`: the business is always the caller's, never the body's. */
const keyOf = (ctx: Ctx, ref: OrderExportFileRef): ObjectKey =>
  exportFileKey({ businessId: ctx.businessId, storeId: toStoreId(ref.storeId) }, ref.exportId);

/**
 * {@link OrderExportFilesPort} on catalog-import's format writers (each guards text cells against formulas, D2209) and
 * its private bucket (D2208, D4208): the same keys, so a download can only ever name an export of the caller's own
 * business and store.
 */
@Injectable()
export class OrderExportFilesAdapter implements OrderExportFilesPort<Ctx> {
  private readonly formats = spreadsheetFormats();

  constructor(@Inject(CATALOG_IMPORT_OBJECT_STORAGE) private readonly storage: CatalogImportObjectStorage) {}

  async write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly OrderExportCell[])[],
  ): Promise<OrderExportFile> {
    const adapter = this.formats.get(format);
    const bytes = await adapter.writer.write(header, rows);
    return { bytes, contentType: adapter.contentType, extension: adapter.extension };
  }

  store(ctx: Ctx, ref: OrderExportFileRef, file: OrderExportFile): Promise<void> {
    return this.storage.write(keyOf(ctx, ref), file.bytes, file.contentType);
  }

  downloadUrl(
    ctx: Ctx,
    ref: OrderExportFileRef,
    download: { readonly name: string; readonly format: ImportFormat },
  ): Promise<string> {
    const adapter = this.formats.get(download.format);
    return this.storage.presignGet(keyOf(ctx, ref), {
      ttlSeconds: ORDER_EXPORT_DOWNLOAD_TTL_SECONDS,
      downloadName: `${download.name}.${adapter.extension}`,
      contentType: adapter.contentType,
    });
  }
}
