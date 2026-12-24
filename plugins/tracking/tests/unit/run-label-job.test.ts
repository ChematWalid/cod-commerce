import { TRACKING_ERROR_CODES as C, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { RunLabelJobService } from '../../application/run-label-job.service';
import type { LabelJob } from '../../domain/ports/label-jobs.port';

const scope = { businessId: toBusinessId('9') };
const requester = { userId: '3', channelId: '4' };

/** The job over in-memory ports: its moves and files are kept. */
function jobOver(parts: {
  status?: LabelJob['status'];
  gone?: boolean;
  reached?: boolean;
  fault?: Error;
  carriers?: boolean;
  refused?: number;
}) {
  const moves: string[] = [];
  const files: string[] = [];
  const drawn: unknown[] = [];
  const job: LabelJob = { id: '1', status: parts.status ?? 'queued', orderIds: ['5', '6'], requester, errorCode: null };
  const ours = { dispatching: false, carrierLabel: null, label: { carrier: 'ours' } as never };
  const ref = { reference: 'ref-6', trackingNumber: 'T-6', carrierParcelId: null };
  const theirs = { ...ours, carrierLabel: parts.carriers === true ? { accountId: '7', parcel: ref } : null };
  const service = new RunLabelJobService<string>({
    reach: {
      run: (_ctx, _need, work) =>
        work({ scope, of: (ids) => Promise.resolve(new Set(parts.reached === false ? [] : ids)) }),
      requesterOf: () => Promise.resolve(null),
    },
    labels: { of: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, id === '6' ? theirs : ours]))) },
    requesters: {
      of: () => requester,
      scopeOf: () => scope,
      contextOf: () => Promise.resolve(parts.gone === true ? undefined : 'ctx'),
    },
    jobs: {
      countOpen: () => Promise.resolve(0),
      create: () => Promise.resolve(job),
      find: () => Promise.resolve(job),
      move: (_scope, _id, { status, errorCode }) => {
        moves.push(errorCode === undefined ? status : `${status} ${errorCode}`);
        return Promise.resolve();
      },
    },
    carrierLabels: {
      fetch: (_scope, refs) =>
        Promise.resolve(new Map(refs.map(({ parcel }) => [parcel.reference, Buffer.from(parcel.trackingNumber)]))),
    },
    renderer: {
      render: (sheets) => {
        drawn.push(...sheets);
        if (parts.fault !== undefined) return Promise.reject(parts.fault);
        return Promise.resolve({ pdf: new Uint8Array(), refused: parts.refused ?? 0 });
      },
    },
    files: {
      store: (_scope, id) => {
        files.push(id);
        return Promise.resolve();
      },
    },
    signals: { labelling: (_end, work) => work() },
  });
  return { service, moves, files, drawn };
}

describe('the label job', () => {
  it('makes the PDF under the job id and ends done; one that is over does nothing', async () => {
    const open = jobOver({});
    const over = jobOver({ status: 'done' });

    await open.service.run(scope, '1', false);
    await over.service.run(scope, '1', false);

    expect([open.moves, open.files]).toEqual([['running', 'done'], ['1']]);
    expect([over.moves, over.files]).toEqual([[], []]);
  });

  it("puts a carrier's own label where its order was asked for", async () => {
    const { service, moves, drawn } = jobOver({ carriers: true });

    await service.run(scope, '1', false);

    expect([moves, drawn]).toEqual([
      ['running', 'done'],
      [{ label: { carrier: 'ours' } }, { label: { carrier: 'ours' }, carrierPdf: Buffer.from('T-6') }],
    ]);
  });

  it("keeps the PDF and says so when some of the carriers' labels cannot be printed", async () => {
    const { service, moves, files } = jobOver({ carriers: true, refused: 1 });

    await service.run(scope, '1', false);

    expect([moves, files]).toEqual([['running', `done ${C.CARRIER_LABEL_UNAVAILABLE}`], ['1']]);
  });

  it('ends refused, without a file, when none of the labels can be printed', async () => {
    const { service, moves, files } = jobOver({ carriers: true, refused: 2 });

    await service.run(scope, '1', false);

    expect([moves, files]).toEqual([['running', `failed ${C.CARRIER_LABEL_UNAVAILABLE}`], []]);
  });

  it.each([
    ['the requester may print no more', { gone: true }],
    ['an order left their reach', { reached: false }],
  ])('ends refused, without a retry or a file, when %s', async (_case, parts) => {
    const { service, moves, files } = jobOver(parts);

    await service.run(scope, '1', false);

    expect([moves, files]).toEqual([['running', `failed ${C.NOT_FOUND}`], []]);
  });

  it('leaves a fault to the queue, and ends failed on the last run', async () => {
    const { service, moves } = jobOver({ fault: new Error('bucket') });

    await expect(service.run(scope, '1', false)).rejects.toThrow('bucket');
    await expect(service.run(scope, '1', true)).rejects.toThrow('bucket');

    expect(moves).toEqual(['running', 'running', `failed ${C.LABELS_FAILED}`]);
  });
});
