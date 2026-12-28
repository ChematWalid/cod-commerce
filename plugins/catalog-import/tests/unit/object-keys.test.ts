import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  errorReportKey,
  exportFileKey,
  importSourceKey,
  isDownloadKey,
  labelFileKey,
  stockSheetKey,
} from '../../domain/object-keys';

const scope = { businessId: toBusinessId('11'), storeId: toStoreId('22') };

describe('object keys (D2208)', () => {
  it('import key is uploads/b/<b>/s/<s>/imports/<id>/source', () => {
    // Act
    const key = importSourceKey(scope, '7301');

    // Assert
    expect(key).toBe('uploads/b/11/s/22/imports/7301/source');
    expect(isDownloadKey(key)).toBe(false);
  });

  it("a stock sheet is its store's own upload, never a download", () => {
    const key = stockSheetKey(scope, '7304');

    expect(key).toBe('uploads/b/11/s/22/stock/7304/source');
    expect(isDownloadKey(key)).toBe(false);
    expect(() => stockSheetKey(scope, '../7304')).toThrow();
  });

  it('export key is under exports/', () => {
    // Act
    const file = exportFileKey(scope, '7302');
    const report = errorReportKey(scope, '7301');

    // Assert
    expect(file).toBe('exports/b/11/s/22/exports/7302/file');
    expect(report).toBe('exports/b/11/s/22/imports/7301/errors');
    expect([file, report].every(isDownloadKey)).toBe(true);
  });

  it("a labels file is the business's own, under documents/", () => {
    // Act
    const key = labelFileKey(scope.businessId, '7303');

    // Assert
    expect(key).toBe('documents/b/11/labels/7303/file');
    expect(isDownloadKey(key)).toBe(true);
    expect(() => labelFileKey(scope.businessId, '../7303')).toThrow();
  });

  it.each(['abc', '0', '-1', '7301/../9', '', '99999999999999999999'])('refuses a non-snowflake job id "%s"', (id) => {
    // Act and Assert
    expect(() => importSourceKey(scope, id)).toThrow();
    expect(() => exportFileKey(scope, id)).toThrow();
  });
});
