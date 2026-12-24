import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  labelFileKey,
  type ObjectKey,
} from '@cod/plugin-catalog-import';
import { toBusinessId, TRACKING_ROUTES as R } from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { LabelExpiryService } from '../../application/label-expiry.service';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { DocumentsLabelJobQueue } from '../../infrastructure/labels/label-job.queue';
import { LabelFilesAdapter } from '../../infrastructure/labels/label-files.adapter';
import { trackingActionsKit } from './parcel-actions-kit';

const DAY_MS = 86_400_000;
const PDF = new TextEncoder().encode('%PDF-synthetic');

const suite = dispatchSuite(1001, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

let nextId = 9_200_000_000_000_000_000n;

describe('the expiry of generated label files (#637)', { timeout: TEST_TIMEOUT_MS }, () => {
  const storage = () => suite.app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE);
  const expire = () => suite.app.get(LabelExpiryService).run(new Date());
  const isStored = async (key: ObjectKey) => (await storage().head(key)) !== null;
  const jobIds = async () =>
    (await kit.api().sql<{ id: string }>('SELECT id::text AS id FROM parcel_label_job ORDER BY id')).map(
      ({ id }) => id,
    );

  beforeEach(async () => {
    vi.restoreAllMocks();
    await kit.api().sql('DELETE FROM parcel_label_job');
  });

  /** A job of `businessId` that ended `daysAgo` days ago, with its file; its id and the file's key. */
  const aJob = async (businessId: string, daysAgo: number, status = 'done') => {
    nextId += 1n;
    const id = String(nextId);
    await kit.api().sql(
      `INSERT INTO parcel_label_job (id, "businessId", status, "orderIds", "requestedByUserId", "requestedChannelId",
         "createdAt", "updatedAt") VALUES ($1, $2, $3, '["1"]', 1, 1, $4, $4)`,
      [id, businessId, status, new Date(Date.now() - daysAgo * DAY_MS)],
    );
    const scope = { businessId: toBusinessId(businessId) };
    await suite.app.get(LabelFilesAdapter).store(scope, id, PDF);
    return { id, key: labelFileKey(scope.businessId, id) };
  };

  it("deletes every business's files after 7 days with their jobs, and nothing else under documents/", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const old = [await aJob(a.businessId, 8), await aJob(b.businessId, 8), await aJob(a.businessId, 8, 'failed')];
    const kept = [await aJob(a.businessId, 6), await aJob(b.businessId, 0), await aJob(a.businessId, 8, 'running')];
    const carrierLabel = `documents/b/${a.businessId}/carrier-labels/1/file` as ObjectKey;
    await storage().write(carrierLabel, PDF, 'application/pdf');

    // Act
    const outcome = await expire();
    const again = await expire();

    // Assert
    expect([outcome, again]).toEqual([{ expired: 3 }, { expired: 0 }]);
    expect(await Promise.all(old.map(({ key }) => isStored(key)))).toEqual([false, false, false]);
    expect(await Promise.all(kept.map(({ key }) => isStored(key)))).toEqual([true, true, true]);
    expect(await isStored(carrierLabel)).toBe(true);
    expect(await jobIds()).toEqual(kept.map(({ id }) => id));
  });

  it('keeps the job of a file it could not delete, so the next run deletes both', async () => {
    // Arrange
    const { id, key } = await aJob(suite.fixtures.a.businessId, 8);
    vi.spyOn(storage(), 'delete').mockRejectedValueOnce(new Error('storage away'));

    // Act
    const failed = expire();
    await expect(failed).rejects.toThrow('could not be deleted');
    const between = await jobIds();
    await expire();

    // Assert
    expect(between).toEqual([id]);
    expect([await isStored(key), await jobIds()]).toEqual([false, []]);
  });

  it('makes a new file when the same order is printed again', async () => {
    // Arrange
    const { id: orderId } = await kit.dispatched();
    vi.spyOn(suite.app.get(DocumentsLabelJobQueue), 'enqueue').mockResolvedValue();
    const print = async () => String((await kit.api().rest('POST', R.labels, { ids: [orderId] })).body['id']);
    const first = await print();
    await kit
      .api()
      .sql(`UPDATE parcel_label_job SET status = 'done', "updatedAt" = "updatedAt" - interval '8 days' WHERE id = $1`, [
        first,
      ]);

    // Act
    await expire();
    const second = await print();

    // Assert
    expect((await kit.api().rest('GET', pathOf(R.labelJob, first))).status).toBe(404);
    expect(await jobIds()).toEqual([second]);
  });
});
