import { type BusinessId, isSnowflake, tenantObjectKey } from '@cod/shared';
import { InvalidImportInputError } from './errors';
import type { StoreScope } from './store-scope';

declare const objectKeyBrand: unique symbol;

/** A key of the private bucket the server made (D2208); no client text ever becomes one. */
export type ObjectKey = string & { readonly [objectKeyBrand]: 'ObjectKey' };

const UPLOADS_PREFIX = 'uploads/';
const EXPORTS_PREFIX = 'exports/';
const DOCUMENTS_PREFIX = 'documents/';

/** Only a snowflake job id may become a key part, so a key can never climb out of its tenant prefix. */
function jobPart(jobId: string): string {
  if (!isSnowflake(jobId)) throw new InvalidImportInputError();
  return jobId;
}

const keyOf = (prefix: string, scope: StoreScope, parts: readonly [string, string, string]): ObjectKey =>
  `${prefix}${tenantObjectKey(scope, ...parts)}` as ObjectKey;

/**
 * Where an import's uploaded file lives: `uploads/b/<business>/s/<store>/imports/<jobId>/source`.
 *
 * @throws {@link InvalidImportInputError} when `jobId` is not a snowflake
 */
export function importSourceKey(scope: StoreScope, jobId: string): ObjectKey {
  return keyOf(UPLOADS_PREFIX, scope, ['imports', jobPart(jobId), 'source']);
}

/** Where an uploaded stock sheet lives: `uploads/b/<business>/s/<store>/stock/<id>/source`. */
export function stockSheetKey(scope: StoreScope, sheetId: string): ObjectKey {
  return keyOf(UPLOADS_PREFIX, scope, ['stock', jobPart(sheetId), 'source']);
}

/**
 * Where an export's file lives: `exports/b/<business>/s/<store>/exports/<jobId>/file`.
 *
 * @throws {@link InvalidImportInputError} when `jobId` is not a snowflake
 */
export function exportFileKey(scope: StoreScope, jobId: string): ObjectKey {
  return keyOf(EXPORTS_PREFIX, scope, ['exports', jobPart(jobId), 'file']);
}

/**
 * Where an import's per-row error report lives: `exports/b/<business>/s/<store>/imports/<jobId>/errors`.
 *
 * @throws {@link InvalidImportInputError} when `jobId` is not a snowflake
 */
export function errorReportKey(scope: StoreScope, jobId: string): ObjectKey {
  return keyOf(EXPORTS_PREFIX, scope, ['imports', jobPart(jobId), 'errors']);
}

/**
 * Where a PDF of parcel labels lives: `documents/b/<business>/labels/<fileId>/file`. It has no store: one PDF may hold
 * parcels of several.
 *
 * @throws {@link InvalidImportInputError} when `fileId` is not a snowflake
 */
export function labelFileKey(businessId: BusinessId, fileId: string): ObjectKey {
  return `${DOCUMENTS_PREFIX}${tenantObjectKey({ businessId }, 'labels', jobPart(fileId), 'file')}` as ObjectKey;
}

/** Whether `key` lies under `exports/` or `documents/`, the only prefixes a presigned download may name (D2208). */
export function isDownloadKey(key: string): boolean {
  return key.startsWith(EXPORTS_PREFIX) || key.startsWith(DOCUMENTS_PREFIX);
}

/** Whether `key` lies under `uploads/`, the only prefix a presigned upload may name (D2208). */
export function isUploadKey(key: string): boolean {
  return key.startsWith(UPLOADS_PREFIX);
}
