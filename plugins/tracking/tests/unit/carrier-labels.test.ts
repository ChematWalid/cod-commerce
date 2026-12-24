import type { CarrierCallFailure, CarrierCallResult } from '@cod/plugin-carriers';
import { SEMAPHORE_LEASE_MS } from '@cod/plugin-platform-jobs';
import { TRACKING_ERROR_CODES as C, toBusinessId } from '@cod/shared';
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
    const files = await labels.fetch(scope, [refOf('1'), refOf('2')]);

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
    const files = await labels.fetch(
      scope,
      results.map((_, index) => refOf(String(index))),
    );

    // Assert
    const refused = [...files].filter(([, file]) => file === null).map(([reference]) => reference);
    expect(refused).toEqual(['0', String(fitting + 1)]);
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'parcel.labels.pdf_unusable', reason: 'too_large', bytes: CARRIER_LABEL_BYTES_MAX + 1 },
      { event: 'parcel.labels.pdf_unusable', reason: 'job_too_large', bytes: 12 },
    ]);
    warn.mockRestore();
  });

  it.each<[string, CarrierCallResult<null>]>([
    ['has none', { ok: true, value: null }],
    ['refuses the account', failed({ kind: 'auth' })],
    ['is no longer connected', failed({ kind: 'account_missing' })],
  ])('refuses the job when the carrier %s', async (_case, result) => {
    await expect(labelsOver(result).labels.fetch(scope, [refOf('1')])).rejects.toMatchObject({
      code: C.CARRIER_LABEL_UNAVAILABLE,
    });
  });

  it.each(['unavailable', 'no_answer', 'breaker_open', 'account_changed'] as const)(
    'leaves "%s" to the next run of the job',
    async (kind) => {
      await expect(labelsOver(failed({ kind })).labels.fetch(scope, [refOf('1')])).rejects.toMatchObject({
        name: 'CarrierLabelFault',
      });
    },
  );

  it('waits for its turn, then goes on with the same parcel', async () => {
    // Arrange
    vi.useRealTimers();
    const soon = failed({ kind: 'bucket_empty', retryAfterSeconds: 0.01 });
    const { asked, labels } = labelsOver(pdf('one'), soon, soon, pdf('two'));

    // Act
    const files = await labels.fetch(scope, [refOf('1'), refOf('2')]);

    // Assert
    expect([...files.values()].map((file) => Buffer.from(file ?? []).toString())).toEqual(['one', 'two']);
    expect(asked).toHaveLength(4);
  });

  it("gives a hundred labels the 304 s the slowest carrier's rate needs, within the running job's lease", () => {
    expect(carrierLabelsFetchMs(100)).toBeGreaterThan(304_000);
    expect(carrierLabelsFetchMs(100)).toBeLessThan(SEMAPHORE_LEASE_MS);
  });

  it('ends the job when the carrier answers too slowly, not only when its turn is far away', async () => {
    // Arrange
    const now = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(0);
    now.mockReturnValue(carrierLabelsFetchMs(2) + 1);
    const { asked, labels } = labelsOver(pdf('one'), pdf('two'));

    // Act + Assert
    await expect(labels.fetch(scope, [refOf('1'), refOf('2')])).rejects.toMatchObject({
      code: C.CARRIER_LABEL_UNAVAILABLE,
    });
    expect(asked).toHaveLength(1);
    now.mockRestore();
  });

  it('ends the job when its turn is too far away: a new run would ask for every label again', async () => {
    const far = failed({ kind: 'bucket_empty', retryAfterSeconds: 67 });

    await expect(labelsOver(far).labels.fetch(scope, [refOf('1')])).rejects.toMatchObject({
      code: C.CARRIER_LABEL_UNAVAILABLE,
    });
  });
});
