import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  labelFileKey,
} from '@cod/plugin-catalog-import';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { LabelFiles } from '../../domain/ports/labels.port';

const PDF = 'application/pdf';
const LINK_TTL_SECONDS = 3600;
const MS_PER_SECOND = 1000;

/** {@link LabelFiles} in the private bucket, under the business's own prefix (ADR 0011, 0012). */
@Injectable()
export class LabelFilesAdapter implements LabelFiles {
  constructor(
    @Inject(CATALOG_IMPORT_OBJECT_STORAGE) private readonly storage: CatalogImportObjectStorage,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  async store({ businessId }: TenantScope, pdf: Uint8Array): Promise<{ url: string; expiresAt: Date }> {
    const id = this.ids.next();
    const key = labelFileKey(businessId, id);
    await this.storage.write(key, pdf, PDF);
    const expiresAt = new Date(Date.now() + LINK_TTL_SECONDS * MS_PER_SECOND);
    const download = { ttlSeconds: LINK_TTL_SECONDS, downloadName: `labels-${id}.pdf`, contentType: PDF };
    return { url: await this.storage.presignGet(key, download), expiresAt };
  }
}
