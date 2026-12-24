import { fork } from 'node:child_process';
import { extname, join } from 'node:path';
import { TRACKING_ERROR_CODES } from '@cod/shared';
import {
  CARRIER_LABEL_PAGES_MAX,
  CARRIER_LABEL_UNPACKED_BYTES_MAX,
  LABEL_JOIN_ALONE_MS,
  LABEL_JOIN_ANSWER_BYTES_MAX,
  LABEL_JOIN_HEAP_MB,
  LABEL_JOIN_MS,
  LABEL_RESCUE_MS,
} from '../../domain/constants';
import { TrackingRefusalError } from '../../domain/errors';

/** What the process is asked: one PDF of the carriers' files, with our page of the same place where there is none. */
export interface JoinRequest {
  /** Ours: one page for each place. */
  readonly own: Uint8Array;
  readonly theirs: readonly (Uint8Array | null)[];
  readonly pagesMax: number;
  readonly unpackedBytesMax: number;
  readonly answerBytesMax: number;
}

/** A carrier's file that is not in the PDF. */
export interface RefusedFile {
  readonly index: number;
  readonly reason: 'too_many_pages' | 'unpacks_too_large' | 'unreadable' | 'crashed' | 'timeout';
  readonly errorClass?: string;
}

export interface JoinAnswer {
  readonly pdf: Uint8Array;
  readonly refused: readonly RefusedFile[];
  /** What the answer cost, in microseconds of the processor: how busy the machine is does not change it. */
  readonly cpu: number;
}

/** The PDF, and which files are not in it. */
export type JoinedLabels = Omit<JoinAnswer, 'cpu'>;

/** The process ended without an answer: one of the files is more than it could take. */
class LabelJoinEndedError extends Error {
  override readonly name = 'LabelJoinEndedError';

  constructor(readonly reason: 'crashed' | 'timeout') {
    super(`The process that reads carrier labels ended: ${reason}`);
  }
}

/** Compiled beside this file, or its source when that is what runs. */
const SCRIPT = join(__dirname, `label-join.process${extname(__filename)}`);

/** One question to a process of its own, which gets none of our environment and is ended whatever comes of it. */
function ask(own: Uint8Array, theirs: JoinRequest['theirs'], timeoutMs: number): Promise<JoinAnswer> {
  const child = fork(SCRIPT, [], {
    execArgv: [`--max-old-space-size=${String(LABEL_JOIN_HEAP_MB)}`],
    env: {},
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const request: JoinRequest = {
    ...{ own, theirs },
    pagesMax: CARRIER_LABEL_PAGES_MAX,
    unpackedBytesMax: CARRIER_LABEL_UNPACKED_BYTES_MAX,
    answerBytesMax: LABEL_JOIN_ANSWER_BYTES_MAX,
  };
  let timer: NodeJS.Timeout | undefined;
  return new Promise<JoinAnswer>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new LabelJoinEndedError('timeout'));
    }, timeoutMs);
    child.once('message', (answer) => {
      resolve(answer as JoinAnswer);
    });
    // A process that could not start is a fault of the machine: the queue tries the job again.
    child.once('error', reject);
    child.once('exit', () => {
      reject(new LabelJoinEndedError('crashed'));
    });
    // A failed send is told by the exit that caused it.
    child.send(request, () => undefined);
  }).finally(() => {
    clearTimeout(timer);
    child.kill('SIGKILL');
  });
}

/** The answer, or how the process ended without one. */
async function unlessEnded(asked: Promise<JoinAnswer>): Promise<JoinAnswer | LabelJoinEndedError['reason']> {
  try {
    return await asked;
  } catch (error: unknown) {
    if (error instanceof LabelJoinEndedError) return error.reason;
    throw error;
  }
}

/** The join before this one: one at a time, so several jobs never hold several of these processes in memory. */
let before: Promise<void> = Promise.resolve();

/**
 * One PDF of `theirs`, the carriers' files, apart from this process: a file that is too much for it costs itself only.
 * `own` has a page for each place, used where there is no file or it was refused.
 *
 * @throws {TrackingRefusalError} `carrier-label-unavailable` when the files are too much even without the worst ones.
 */
export function joinLabels(own: Uint8Array, theirs: JoinRequest['theirs']): Promise<JoinedLabels> {
  const joined = before.then(() => joinNow(own, theirs));
  // Its PDF must not stay in memory until the next join.
  const over = (): void => undefined;
  before = joined.then(over, over);
  return joined;
}

async function joinNow(own: Uint8Array, theirs: JoinRequest['theirs']): Promise<JoinedLabels> {
  const answer = await unlessEnded(ask(own, theirs, LABEL_JOIN_MS));
  return typeof answer === 'string' ? joinWithoutTheWorst(own, theirs) : answer;
}

/**
 * Reads each file alone to find those that end the process, then joins the others. Files may be too much only together:
 * then the half that cost most is dropped, as often as needed, so that ordinary labels are the last to go.
 */
async function joinWithoutTheWorst(own: Uint8Array, theirs: JoinRequest['theirs']): Promise<JoinedLabels> {
  const deadline = Date.now() + LABEL_RESCUE_MS;
  const within = (ms: number): number => Math.max(Math.min(ms, deadline - Date.now()), 0);
  const kept = [...theirs];
  const dropped: RefusedFile[] = [];
  const drop = (index: number, reason: RefusedFile['reason']): void => {
    kept[index] = null;
    dropped.push({ index, reason });
  };
  const read: { readonly index: number; readonly cpu: number }[] = [];
  for (const [index, file] of theirs.entries()) {
    if (file === null) continue;
    const answer = await unlessEnded(ask(own, [file], within(LABEL_JOIN_ALONE_MS)));
    if (typeof answer === 'string') drop(index, answer);
    else read.push({ index, cpu: answer.cpu });
  }
  read.sort((left, right) => left.cpu - right.cpu);
  for (;;) {
    const answer = await unlessEnded(ask(own, kept, within(LABEL_JOIN_MS)));
    if (typeof answer !== 'string') return { pdf: answer.pdf, refused: [...dropped, ...answer.refused] };
    if (read.length < 2 || within(1) === 0) {
      throw new TrackingRefusalError(TRACKING_ERROR_CODES.CARRIER_LABEL_UNAVAILABLE);
    }
    for (const { index } of read.splice(Math.ceil(read.length / 2))) drop(index, answer);
  }
}
