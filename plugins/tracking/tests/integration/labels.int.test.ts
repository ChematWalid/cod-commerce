import { CATALOG_IMPORT_OBJECT_STORAGE, type CatalogImportObjectStorage } from '@cod/plugin-catalog-import';
import { type LabelJobView, TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { RunLabelJobService } from '../../application/run-label-job.service';
import { OPEN_LABEL_JOBS_MAX } from '../../domain/constants';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { DocumentsLabelJobQueue } from '../../infrastructure/labels/label-job.queue';
import { PdfLabelRenderer } from '../../infrastructure/labels/pdf-label-renderer';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(990, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

const MEMBER = ['orders.view', 'orders.view-all'] as const;
const PRINTER = [...MEMBER, 'orders.print-labels'] as const;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const JOB_TIMEOUT_MS = 60_000;
/**
 * What "still answers quickly" means here, harsher than production: the worker shares the API's process. One request may
 * meet the fonts being read or the file being written, on a busy machine.
 */
const TYPICAL_MS = 500;
const SLOWEST_MS = 3_000;

describe('parcel labels (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  const print = (ids: readonly string[]) => kit.api().rest('POST', R.labels, { ids });
  const poll = (id: string) => kit.api().rest('GET', pathOf(R.labelJob, id));
  const codeOf = ({ status, body }: Awaited<ReturnType<typeof print>>) => [status, body['code']];
  const queued = async (ids: readonly string[]): Promise<string> => {
    const answer = await print(ids);
    expect([answer.status, answer.body['status']], answer.text).toEqual([202, 'queued']);
    return String(answer.body['id']);
  };
  /** Polls as the signed-in member until the job is over. */
  const over = (id: string): Promise<LabelJobView> =>
    vi.waitFor(
      async () => {
        const { body, text } = await poll(id);
        expect(['done', 'failed'], text).toContain(body['status']);
        return body as unknown as LabelJobView;
      },
      { timeout: JOB_TIMEOUT_MS, interval: 100 },
    );
  const runJob = async (id: string) =>
    suite.app.get(RunLabelJobService).run(await kit.api().scopeOf(suite.fixtures.a), id, true);
  /** What was drawn and which private keys were written while the test ran. */
  const watched = () => ({
    render: vi.spyOn(suite.app.get(PdfLabelRenderer), 'render'),
    write: vi.spyOn(suite.app.get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE), 'write'),
  });
  /** Keeps the jobs off the queue. */
  const held = () => vi.spyOn(suite.app.get(DocumentsLabelJobQueue), 'enqueue').mockResolvedValue();
  afterEach(async () => {
    vi.restoreAllMocks();
    Object.assign(fakes.finds.capabilities, { ownLabel: false });
    await kit.api().sql('DELETE FROM parcel_label_job');
  });

  it('makes one private PDF, a page per order as asked, with the edited buyer, and an hour-long link', async () => {
    // Arrange
    const [first, second] = [await kit.dispatched(), await kit.dispatched()];
    await kit
      .api()
      .sql(
        `UPDATE cod_order SET "customerName" = 'محمد Edited', "phoneE164" = '+213661000999', address = 'New street' WHERE id = $1`,
        [first.id],
      );
    const { render, write } = watched();
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));

    // Act
    const id = await queued([second.id, first.id]);
    const job = await over(id);

    // Assert
    expect(job).toMatchObject({ id, status: 'done', errorCode: null });
    const parcels = [await kit.rowOf(second.parcelId), await kit.rowOf(first.parcelId)];
    const labels = render.mock.calls[0]?.[0] ?? [];
    expect(labels.map(({ trackingNumber }) => trackingNumber)).toEqual(
      parcels.map(({ trackingNumber }) => trackingNumber),
    );
    expect(labels[1]).toMatchObject({ recipient: 'محمد Edited', phone: '0661000999', address: 'New street' });
    expect(labels[1]?.items[0]?.label).toEqual(expect.any(String));
    const [key, bytes] = write.mock.calls[0] ?? [];
    expect(write).toHaveBeenCalledTimes(1);
    expect(key).toBe(`documents/b/${suite.fixtures.a.businessId}/labels/${id}/file`);
    expect(
      Buffer.from(bytes as Uint8Array)
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    expect(job.file?.url).toContain(key);
    const left = Date.parse(String(job.file?.expiresAt)) - Date.now();
    expect(left).toBeGreaterThan(HOUR_MS - MINUTE_MS);
    expect(left).toBeLessThanOrEqual(HOUR_MS);
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toMatch(/Edited|661000999|New street/);
  });

  it('answers the request without drawing, and other requests while 100 long labels are drawn', async () => {
    // Arrange: a real job whose one order becomes 100 labels of long Arabic text, each its own.
    const { id: orderId } = await kit.dispatched();
    const renderer = suite.app.get(PdfLabelRenderer);
    const draw = renderer.render.bind(renderer);
    const render = vi.spyOn(renderer, 'render').mockImplementation(([label]) => {
      if (label === undefined) throw new Error('no label');
      const long = (page: number, words: number) => `${String(page)} شارع الاستقلال حي النصر `.repeat(words);
      return draw(
        Array.from({ length: 100 }, (_, page) => ({
          ...label,
          recipient: long(page, 10),
          address: long(page, 80),
          items: Array.from({ length: 20 }, (__, item) => ({ label: long(page * 100 + item, 10), quantity: 1 })),
        })),
      );
    });
    const release = vi.fn<() => void>();
    const queue = suite.app.get(DocumentsLabelJobQueue);
    const enqueue = queue.enqueue.bind(queue);
    vi.spyOn(queue, 'enqueue').mockImplementation((scope, id) => {
      release.mockImplementation(() => void enqueue(scope, id));
      return Promise.resolve();
    });

    // Act
    const id = await queued([orderId]);
    const drawnInRequest = render.mock.calls.length;
    release();
    const waits: number[] = [];
    let status: unknown = 'queued';
    while (status !== 'done') {
      const asked = performance.now();
      const answer = await poll(id);
      waits.push(performance.now() - asked);
      ({ status } = answer.body);
      expect([answer.status, status === 'failed'], answer.text).toEqual([200, false]);
    }
    waits.sort((a, b) => a - b);

    // Assert
    expect(drawnInRequest).toBe(0);
    expect(waits.length).toBeGreaterThan(5);
    expect(waits[Math.floor(waits.length / 2)]).toBeLessThan(TYPICAL_MS);
    expect(waits.at(-1)).toBeLessThan(SLOWEST_MS);
  });

  it('refuses the whole request for an unknown, undispatched or carrier-printed parcel, keeping no job', async () => {
    // Arrange
    const { id } = await kit.dispatched();
    const taken = await kit.dispatched('idempotent');
    await kit.asked('undispatch', taken.id);

    // Act
    const unknown = await print([id, '999999']);
    const undispatched = await print([id, taken.id]);
    Object.assign(fakes.finds.capabilities, { ownLabel: true });
    const theirs = await print([id]);
    const many = await print(Array.from({ length: 101 }, (_, index) => String(index + 1)));

    // Assert
    expect([unknown, undispatched, theirs, many].map(codeOf)).toEqual([
      [404, C.NOT_FOUND],
      [404, C.NOT_FOUND],
      [422, C.CARRIER_LABEL_UNAVAILABLE],
      [422, C.INVALID_INPUT],
    ]);
    expect(await kit.api().sql('SELECT id FROM parcel_label_job')).toEqual([]);
  });

  it('lets a business have a few PDFs in the making, whatever another one has', async () => {
    // Arrange
    held();
    const { id } = await kit.dispatched();
    for (let open = 0; open < OPEN_LABEL_JOBS_MAX; open += 1) await queued([id]);

    // Act
    const refused = await print([id]);
    await kit.api().sql('UPDATE parcel_label_job SET "businessId" = $1', [suite.fixtures.b.businessId]);
    const allowed = await print([id]);

    // Assert
    expect([codeOf(refused), allowed.status]).toEqual([[429, C.LABELS_BUSY], 202]);
  });

  it('asks orders.print-labels, reaches only the orders the member lists, and never another business', async () => {
    // Arrange
    const { id } = await kit.dispatched();
    held();

    // Act
    await kit.api().asMember(suite.fixtures.a, [...MEMBER, 'tracking.view']);
    const forbidden = await print([id]);
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.print-labels']);
    const unassigned = await print([id]);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = await print([id]);
    const kept = await kit.api().sql('SELECT id FROM parcel_label_job');
    await kit.api().asMember(suite.fixtures.a, PRINTER);
    const allowed = await print([id]);

    // Assert
    expect([forbidden.status, unassigned.status, byB.status, allowed.status]).toEqual([403, 404, 404, 202]);
    expect(kept).toEqual([]);
  });

  it('shows a PDF to the member who asked only, and to nobody of another business', async () => {
    // Arrange
    const { id: orderId } = await kit.dispatched();
    const id = await queued([orderId]);
    await over(id);

    // Act
    await kit.api().asMember(suite.fixtures.a, PRINTER);
    const colleague = await poll(id);
    await kit.api().asOwner(suite.fixtures.b);
    const [byB, unknown, malformed] = [await poll(id), await poll('999999'), await poll('x')];

    // Assert
    expect([colleague, byB, unknown, malformed].map(codeOf)).toEqual(Array(4).fill([404, C.BATCH_NOT_FOUND]));
  });

  it('checks the member again in the worker: a role lost since makes no PDF', async () => {
    // Arrange
    const { id: orderId } = await kit.dispatched();
    held();
    await kit.api().asMember(suite.fixtures.a, PRINTER);
    const [kept, lost] = [await queued([orderId]), await queued([orderId])];
    const { write } = watched();

    // Act
    await runJob(kept);
    const written = write.mock.calls.length;
    await kit
      .api()
      .sql(
        `DELETE FROM user_roles_role WHERE "userId" = (SELECT "requestedByUserId" FROM parcel_label_job WHERE id = $1)`,
        [lost],
      );
    await runJob(lost);

    // Assert
    const jobs = await kit.api().sql('SELECT status, "errorCode" FROM parcel_label_job ORDER BY id');
    expect(jobs).toEqual([
      { status: 'done', errorCode: null },
      { status: 'failed', errorCode: C.NOT_FOUND },
    ]);
    expect([written, write.mock.calls.length]).toEqual([1, 1]);
  });

  it('queues a lost job again, and fails one that stopped while it was drawn', async () => {
    // Arrange
    const { id: orderId } = await kit.dispatched();
    held();
    const [lost, stopped] = [await queued([orderId]), await queued([orderId])];
    const age = `UPDATE parcel_label_job SET "updatedAt" = "updatedAt" - interval '1 hour', status = $2 WHERE id = $1`;
    await kit.api().sql(age, [lost, 'queued']);
    await kit.api().sql(age, [stopped, 'running']);

    // Act
    await kit.reconcile();

    // Assert
    expect(await over(stopped)).toMatchObject({ status: 'failed', errorCode: C.LABELS_FAILED });
    expect((await over(lost)).status).toBe('done');
  });
});
