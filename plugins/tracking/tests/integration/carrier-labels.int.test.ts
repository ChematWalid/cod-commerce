import { CATALOG_IMPORT_OBJECT_STORAGE, type CatalogImportObjectStorage } from '@cod/plugin-catalog-import';
import { type CarrierAccountView, type ParcelRef, TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { RunLabelJobService } from '../../application/run-label-job.service';
import { CARRIER_LABEL_BYTES_MAX } from '../../domain/constants';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { DocumentsLabelJobQueue } from '../../infrastructure/labels/label-job.queue';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(998, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

describe("carriers' own labels (P5.S4)", { timeout: TEST_TIMEOUT_MS }, () => {
  const print = (ids: readonly string[]) => kit.api().rest('POST', R.labels, { ids });
  /** A job kept off the queue, so that each test runs it itself. */
  const queued = async (ids: readonly string[]): Promise<string> => {
    vi.spyOn(suite.app.get(DocumentsLabelJobQueue), 'enqueue').mockResolvedValue();
    const answer = await print(ids);
    expect([answer.status, answer.body['status']], answer.text).toEqual([202, 'queued']);
    return String(answer.body['id']);
  };
  const runJob = async (id: string, business: BusinessFixture = suite.fixtures.a) =>
    suite.app.get(RunLabelJobService).run(await kit.api().scopeOf(business), id, true);
  const poll = async (id: string) => (await kit.api().rest('GET', pathOf(R.labelJob, id))).body;
  const writes = () => vi.spyOn(suite.app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE), 'write');
  afterEach(async () => {
    vi.restoreAllMocks();
    Object.assign(fakes.finds.capabilities, { ownLabel: false });
    await kit.api().sql('DELETE FROM parcel_label_job');
  });

  /** The fake carrier prints its own labels: a page as wide as it says, or none; answers what it was asked. */
  const carrierPrinting = (width: number | null) => {
    const asked: string[] = [];
    const getLabels = async ({ accountId }: CarrierAccountView, parcels: readonly ParcelRef[]) => {
      asked.push(`${accountId} ${parcels.map(({ trackingNumber }) => trackingNumber).join()}`);
      if (width === null) return null;
      const pdf = await PDFDocument.create();
      pdf.addPage([width, width]);
      return pdf.save();
    };
    Object.assign(fakes.finds.capabilities, { ownLabel: true });
    Object.assign(fakes.finds, { getLabels });
    return asked;
  };

  it("fetches a carrier's own label in the worker only, and joins it with ours as asked", async () => {
    // Arrange
    const [theirs, ours] = [await kit.dispatched(), await kit.dispatched('idempotent')];
    const asked = carrierPrinting(200);
    const write = writes();

    // Act
    const id = await queued([theirs.id, ours.id]);
    const askedInRequest = asked.length;
    await runJob(id);

    // Assert
    expect(askedInRequest).toBe(0);
    const { trackingNumber, carrierAccountId } = await kit.rowOf(theirs.parcelId);
    expect(asked).toEqual([`${String(carrierAccountId)} ${String(trackingNumber)}`]);
    expect(await poll(id)).toMatchObject({ status: 'done' });
    const [key, bytes] = write.mock.calls[0] ?? [];
    expect(key).toBe(`documents/b/${suite.fixtures.a.businessId}/labels/${id}/file`);
    const pages = (await PDFDocument.load(bytes as Uint8Array)).getPages();
    expect(pages.map((page) => Math.round(page.getWidth()))).toEqual([200, 298]);
  });

  it('prints the other labels when one is too large, and says so', async () => {
    // Arrange
    const [theirs, ours] = [await kit.dispatched(), await kit.dispatched('idempotent')];
    carrierPrinting(200);
    Object.assign(fakes.finds, { getLabels: () => Promise.resolve(new Uint8Array(CARRIER_LABEL_BYTES_MAX + 1)) });
    const write = writes();

    // Act
    const id = await queued([theirs.id, ours.id]);
    await runJob(id);

    // Assert
    expect(await poll(id)).toMatchObject({ status: 'done', errorCode: C.CARRIER_LABEL_UNAVAILABLE });
    const pages = (await PDFDocument.load(write.mock.calls[0]?.[1] as Uint8Array)).getPages();
    expect(pages.map((page) => Math.round(page.getWidth()))).toEqual([298, 298]);
  });

  it('prints the other labels when the carrier has none for one parcel, and says so', async () => {
    // Arrange
    const [theirs, ours] = [await kit.dispatched(), await kit.dispatched('idempotent')];
    carrierPrinting(null);
    const write = writes();

    // Act
    const id = await queued([theirs.id, ours.id]);
    await runJob(id);

    // Assert
    expect(await poll(id)).toMatchObject({ status: 'done', errorCode: C.CARRIER_LABEL_UNAVAILABLE });
    expect((await PDFDocument.load(write.mock.calls[0]?.[1] as Uint8Array)).getPageCount()).toBe(2);
  });

  it('ends a job the carrier has no label for, writing nothing', async () => {
    // Arrange
    const { id: orderId } = await kit.dispatched();
    carrierPrinting(null);
    const write = writes();

    // Act
    const id = await queued([orderId]);
    await runJob(id);
    const job = await poll(id);

    // Assert
    expect(job).toMatchObject({ status: 'failed', errorCode: C.CARRIER_LABEL_UNAVAILABLE, file: null });
    expect(write).not.toHaveBeenCalled();
  });

  it("never asks a carrier for another business's parcel, whatever the job's row says", async () => {
    // Arrange: A's order in a job that belongs to B
    const { id: orderId } = await kit.dispatched();
    const asked = carrierPrinting(200);
    const write = writes();
    const id = await queued([orderId]);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = await print([orderId]);
    await kit
      .api()
      .sql('UPDATE parcel_label_job SET "businessId" = $2 WHERE id = $1', [id, suite.fixtures.b.businessId]);

    // Act
    await runJob(id, suite.fixtures.b);

    // Assert
    expect([byB.status, byB.body['code']]).toEqual([404, C.NOT_FOUND]);
    expect([asked, write.mock.calls.length]).toEqual([[], 0]);
    const jobs = await kit.api().sql('SELECT status, "errorCode" FROM parcel_label_job');
    expect(jobs).toEqual([{ status: 'failed', errorCode: C.NOT_FOUND }]);
  });
});
