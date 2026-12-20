import { spreadsheetFormats } from '@cod/plugin-catalog-import';
import type { ImportFormat } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CustomerExportFile, CustomerExportFilesPort } from '../application/ports/customers-api.port';
import type { CustomerExportCell } from '../domain/customer-export';

/**
 * {@link CustomerExportFilesPort} on catalog-import's format writers, as order-ops' export (D4208): each guards text
 * cells against formulas (D2209) and writes CSV with a byte order mark and CRLF lines, or xlsx without formulas.
 */
@Injectable()
export class CustomerExportFilesAdapter implements CustomerExportFilesPort {
  private readonly formats = spreadsheetFormats();

  async write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly CustomerExportCell[])[],
  ): Promise<CustomerExportFile> {
    const adapter = this.formats.get(format);
    const bytes = await adapter.writer.write(header, rows);
    return { bytes, contentType: adapter.contentType, extension: adapter.extension };
  }
}
