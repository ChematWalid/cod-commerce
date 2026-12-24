import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  labelFileKey,
} from '@cod/plugin-catalog-import';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { LabelFiles } from '../../domain/ports/labels.port';

const PDF = 'application/pdf';
const LINK_TTL_SECONDS = 3600;
const MS_PER_SECOND = 1000;

/** {@link LabelFiles} in the private bucket, under the business's own prefix (ADR 0011, 0012). */
@Injectable()
export class LabelFilesAdapter implements LabelFiles {
  constructor(@Inject(CATALOG_IMPORT_OBJECT_STORAGE) private readonly storage: CatalogImportObjectStorage) {}

  store({ businessId }: TenantScope, jobId: string, pdf: Uint8Array): Promise<void> {
    return this.storage.write(labelFileKey(businessId, jobId), pdf, PDF);
  }

  remove({ businessId }: TenantScope, jobId: string): Promise<void> {
    return this.storage.delete(labelFileKey(businessId, jobId));
  }

  async link({ businessId }: TenantScope, jobId: string): Promise<{ url: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + LINK_TTL_SECONDS * MS_PER_SECOND);
    const download = { ttlSeconds: LINK_TTL_SECONDS, downloadName: `labels-${jobId}.pdf`, contentType: PDF };
    return { url: await this.storage.presignGet(labelFileKey(businessId, jobId), download), expiresAt };
  }
}
