import type { AbandonedBusinessDirectoryPort } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PurgeCursorPort } from '../domain/ports/purge-cursor.port';

/** One purge run: the instant it is for, when it must stop, and the clock it reads between batches. */
export interface PurgeRun {
  readonly now: Date;
  readonly deadline: Date;
  readonly clock: () => Date;
}

/** What a purge run did: rows deleted, and 1 when the deadline stopped it before the end. */
export interface PurgeOutcome {
  deleted: number;
  unfinished: number;
}

/** One delete statement: the expired rows it selected, and how many were still expired when deleted. */
export interface PurgeBatch {
  readonly selected: number;
  readonly deleted: number;
}

/** What a rotating purge walks and where it keeps its place. */
export interface RotatingPurgePorts {
  readonly businesses: AbandonedBusinessDirectoryPort;
  readonly cursor: PurgeCursorPort;
}

/** One purge: its task id (the cursor's name), its page and batch sizes, and its delete of one business's batch. */
export interface RotatingPurgeJob {
  readonly taskId: string;
  readonly pageSize: number;
  readonly batchSize: number;
  readonly deleteBatch: (businessId: string) => Promise<PurgeBatch>;
}

/** How one business ended: emptied, cut by the deadline after a batch, or not reached before the deadline. */
type BusinessResult = 'done' | 'cut' | 'untouched';

/** Decimal snowflake ids compared as numbers: a shorter id is smaller, equal lengths compare as text. */
const isAbove = (id: string, limit: string): boolean =>
  id.length === limit.length ? id > limit : id.length > limit.length;

async function* idsAfter(
  ctx: OperationContext,
  businesses: AbandonedBusinessDirectoryPort,
  pageSize: number,
  start: string | null,
): AsyncGenerator<string> {
  let after = start ?? undefined;
  for (;;) {
    const page = await businesses.businessIdsAfter(ctx, after, pageSize);
    yield* page;
    if (page.length < pageSize) return;
    after = page.at(-1);
  }
}

/** Every business once: those after `cursor`, then from the first one up to `cursor` itself (wrap-around). */
async function* businessesFrom(
  ctx: OperationContext,
  businesses: AbandonedBusinessDirectoryPort,
  pageSize: number,
  cursor: string | null,
): AsyncGenerator<string> {
  yield* idsAfter(ctx, businesses, pageSize, cursor);
  if (cursor === null) return;
  for await (const id of idsAfter(ctx, businesses, pageSize, null)) {
    if (isAbove(id, cursor)) return;
    yield id;
  }
}

async function purgeBusiness(
  job: RotatingPurgeJob,
  run: PurgeRun,
  businessId: string,
  progress: PurgeOutcome,
): Promise<BusinessResult> {
  let touched = false;
  for (;;) {
    if (run.clock() >= run.deadline) {
      progress.unfinished = 1;
      return touched ? 'cut' : 'untouched';
    }
    const batch = await job.deleteBatch(businessId);
    touched = true;
    progress.deleted += batch.deleted;
    if (batch.selected < job.batchSize) return 'done';
  }
}

/**
 * Deletes every business's expired rows batch by batch until done or until `run.deadline` (then `unfinished: 1`),
 * starting after the business the previous run stopped at and wrapping round to it (#357): a backlog in the first
 * businesses can no longer starve the later ones run after run. A business cut by the deadline is remembered as
 * reached, so the next run moves on and finishes it on the way round; one not reached at all is where the next run
 * starts. Safe to run late and twice.
 */
export async function rotatingPurge(
  ctx: OperationContext,
  ports: RotatingPurgePorts,
  job: RotatingPurgeJob,
  run: PurgeRun,
): Promise<PurgeOutcome> {
  const progress: PurgeOutcome = { deleted: 0, unfinished: 0 };
  const start = await ports.cursor.read(job.taskId);
  let reached = start;
  for await (const businessId of businessesFrom(ctx, ports.businesses, job.pageSize, start)) {
    const result = await purgeBusiness(job, run, businessId, progress);
    if (result === 'done') {
      reached = businessId;
      continue;
    }
    await ports.cursor.write(job.taskId, result === 'cut' ? businessId : reached);
    return progress;
  }
  await ports.cursor.write(job.taskId, null);
  return progress;
}
