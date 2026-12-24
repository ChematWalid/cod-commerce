import type { CarrierCallFailure, CarrierCallResult } from '@cod/plugin-carriers';
import { SEMAPHORE_LEASE_MS } from '@cod/plugin-platform-jobs';
import {
  CarrierAnswerTooLargeError,
  PARCEL_ACTION_ERROR_CODES as P,
  toBusinessId,
  TRACKING_ERROR_CODES as C,
} from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARRIER_LABEL_BYTES_MAX, CARRIER_LABELS_BYTES_MAX, carrierLabelsFetchMs } from '../../domain/constants';
import { CarrierLabelsAdapter } from '../../infrastructure/labels/carrier-labels.adapter';

const scope = { businessId: toBusinessId('9') };
const refOf = (reference: string) => ({
  accountId: '7',
  parcel: { reference, trackingNumber: `T-${reference}`, carrierParcelId: null },
});
const pdf = (text: string): CarrierCallResult<Uint8Array> => ({ ok: true, value: Buffer.from(text) });
const failed = (failure: CarrierCallFailure): CarrierCallResult<never> => ({ ok: false, failure });

/** The adapter over calls that answer `results` in turn; `asked` holds the business and account of each. */
function labelsOver(...results: CarrierCallResult<Uint8Array | null>[]) {
  const asked: string[] = [];
  const calls = {
    call: ({ businessId }: typeof scope, accountId: string) => {
      asked.push(`${businessId} ${accountId}`);
      return Promise.resolve(results.shift());
    },
  };
  const scopes = { of: (businessId: string) => Promise.resolve({ businessId }) };
  return { asked, labels: new CarrierLabelsAdapter(calls as never, scopes as never) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the carriers' labels", () => {
  it("asks for one parcel at a time, in the job's business", async () => {
    // Arrange
    const { asked, labels } = labelsOver(pdf('one'), pdf('two'));

    // Act
    const { files } = await labels.fetch(scope, [refOf('1'), refOf('2')], false);

    // Assert
    expect([...files].map(([reference, file]) => [reference, Buffer.from(file ?? []).toString()])).toEqual([
      ['1', 'one'],
      ['2', 'two'],
    ]);
    expect(asked).toEqual(['9 7', '9 7']);
  });

  it('leaves out a label that is too large, or one too many for the job, and keeps the others', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const largest: CarrierCallResult<Uint8Array> = { ok: true, value: new Uint8Array(CARRIER_LABEL_BYTES_MAX) };
    const tooLarge: CarrierCallResult<Uint8Array> = { ok: true, value: new Uint8Array(CARRIER_LABEL_BYTES_MAX + 1) };
    const fitting = CARRIER_LABELS_BYTES_MAX / CARRIER_LABEL_BYTES_MAX;
    const results = [tooLarge, ...Array.from({ length: fitting }, () => largest), pdf('one too many')];
    const { labels } = labelsOver(...results);

    // Act
    const refs = results.map((_, index) => refOf(String(index)));
    const { files } = await labels.fetch(scope, refs, false);

    // Assert
    const refused = [...files].filter(([, file]) => file === null).map(([reference]) => reference);
    expect(refused).toEqual(['0', String(fitting + 1)]);
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'parcel.labels.pdf_unusable', reason: 'too_large', bytes: CARRIER_LABEL_BYTES_MAX + 1 },
      { event: 'parcel.labels.pdf_unusable', reason: 'job_too_large', bytes: 12 },
    ]);
    warn.mockRestore();
  });

  it.each<[string, CarrierCallResult<null>, string | null]>([
    ['the carrier has none', { ok: true, value: null }, null],
    ['the carrier refuses the login', failed({ kind: 'auth' }), P.AUTH_FAILED],
    ['the saved login cannot be read', failed({ kind: 'credentials_unreadable' }), P.AUTH_FAILED],
    ['the account is no longer connected', failed({ kind: 'account_missing' }), null],
  ])('goes on without a label when %s, and says why', async (_case, result, missing) => {
    // Arrange
    const { labels } = labelsOver(result, pdf('two'));

    // Act
    const fetched = await labels.fetch(scope, [refOf('1'), refOf('2')], false);

    // Assert
    expect([...fetched.files.values()].map((file) => file && Buffer.from(file).toString())).toEqual([null, 'two']);
    expect(fetched.missing).toBe(missing);
  });

  it('names the refused login before an outage: only the merchant can end it', async () => {
    const { labels } = labelsOver(failed({ kind: 'auth' }), failed({ kind: 'unavailable' }));

    expect(await labels.fetch(scope, [refOf('1'), refOf('2')], true)).toMatchObject({ missing: P.AUTH_FAILED });
  });

  it('goes on without a label whose answer is too large to read', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const adapter = { getLabels: () => Promise.reject(new CarrierAnswerTooLargeError()) };
    const calls = {
      call: async (_scope: unknown, _id: string, work: (...asked: unknown[]) => Promise<unknown>) => ({
        ok: true,
        value: await work(adapter, {}, {}),
      }),
    };
    const labels = new CarrierLabelsAdapter(calls as never, { of: () => Promise.resolve(scope) } as never);

    // Act
    const { files } = await labels.fetch(scope, [refOf('1')], false);

    // Assert
    expect([...files]).toEqual([['1', null]]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('refuses the whole job of a suspended business', async () => {
    const { labels } = labelsOver(failed({ kind: 'business_suspended' }));

    await expect(labels.fetch(scope, [refOf('1')], true)).rejects.toMatchObject({ code: C.CARRIER_LABEL_UNAVAILABLE });
  });

  it.each(['unavailable', 'no_answer', 'breaker_open', 'account_changed'] as const)(
    'leaves "%s" to the next run of the job, and on the last goes on without that label',
    async (kind) => {
      await expect(labelsOver(failed({ kind })).labels.fetch(scope, [refOf('1')], false)).rejects.toMatchObject({
        name: 'CarrierLabelFault',
      });

      const last = await labelsOver(failed({ kind }), pdf('two')).labels.fetch(scope, [refOf('1'), refOf('2')], true);

      expect([...last.files.values()].map((file) => file !== null)).toEqual([false, true]);
      expect(last.missing).toBe(C.LABELS_FAILED);
    },
  );

  it('waits for its turn, then goes on with the same parcel', async () => {
    // Arrange
    vi.useRealTimers();
    const soon = failed({ kind: 'bucket_empty', retryAfterSeconds: 0.01 });
    const { asked, labels } = labelsOver(pdf('one'), soon, soon, pdf('two'));

    // Act
    const { files } = await labels.fetch(scope, [refOf('1'), refOf('2')], false);

    // Assert
    expect([...files.values()].map((file) => Buffer.from(file ?? []).toString())).toEqual(['one', 'two']);
    expect(asked).toHaveLength(4);
  });

  it("gives a hundred labels the 304 s the slowest carrier's rate needs, within the running job's lease", () => {
    expect(carrierLabelsFetchMs(100)).toBeGreaterThan(304_000);
    expect(carrierLabelsFetchMs(100)).toBeLessThan(SEMAPHORE_LEASE_MS);
  });

  it('goes on without the labels there is no time for, and keeps those it has', async () => {
    // Arrange
    const now = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(0);
    now.mockReturnValue(carrierLabelsFetchMs(3) + 1);
    const { asked, labels } = labelsOver(pdf('one'));

    // Act
    const { files, missing } = await labels.fetch(scope, [refOf('1'), refOf('2'), refOf('3')], false);

    // Assert
    expect([...files.values()].map((file) => file !== null)).toEqual([true, false, false]);
    expect(missing).toBe(C.LABELS_FAILED);
    expect(asked).toHaveLength(1);
    now.mockRestore();
  });

  it('goes on without a label whose turn is too far away, and still asks for the next one', async () => {
    const far = failed({ kind: 'bucket_empty', retryAfterSeconds: 300 });

    const { files, missing } = await labelsOver(far, pdf('two')).labels.fetch(scope, [refOf('1'), refOf('2')], false);

    expect([...files.values()].map((file) => file !== null)).toEqual([false, true]);
    expect(missing).toBe(C.LABELS_FAILED);
  });
});
