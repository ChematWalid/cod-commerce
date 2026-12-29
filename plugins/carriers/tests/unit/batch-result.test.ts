import { dispatchBatchResultSchema, type DispatchReason, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { batchResultOf } from '../../domain/batch-result';

const parcel = (codOrderId: string, state: 'dispatching' | 'dispatched' | 'failed', more: object = {}) => ({
  codOrderId,
  state,
  reason: null,
  reasonDetail: null,
  trackingStatus: null,
  ...more,
});
const failed = (codOrderId: string, reason: DispatchReason, reasonDetail: string | null = null) =>
  parcel(codOrderId, 'failed', { reason, reasonDetail });

const BATCH = {
  id: '9',
  preflightFailures: [
    { codOrderId: toSnowflake('1'), reason: 'wrongPhone' as const, detail: null },
    { codOrderId: toSnowflake('2'), reason: 'notConfirmed' as const, detail: null },
  ],
  parcels: [
    parcel('3', 'dispatched', { trackingStatus: 'to-desk' }),
    parcel('4', 'dispatched', { trackingStatus: 'awaiting-validation' }),
    parcel('5', 'dispatching'),
    failed('6', 'carrierRejected', 'Unknown street'),
    failed('7', 'wrongPhone'),
    failed('8', 'provinceUnavailable'),
    failed('10', 'townUnavailable'),
    failed('11', 'stockShort'),
    failed('12', 'carrierAuthFailed'),
    failed('13', 'carrierRateLimited'),
    failed('14', 'senderBalanceRequired'),
    failed('15', 'locationShort'),
  ],
};

describe('batchResultOf (D5109)', () => {
  it('puts each order in every list its result belongs to', () => {
    // Act
    const result = batchResultOf(BATCH, () => true);

    // Assert
    expect(dispatchBatchResultSchema.parse(result)).toEqual(result);
    expect(result).toMatchObject({
      dispatchBatchId: '9',
      dispatchedOrders: ['3', '4'],
      validationQueued: ['4'],
      pending: ['5'],
      nonDispatchedOrders: ['1', '2', '6', '7', '8', '10', '11', '12', '13', '14', '15'],
      wrongPhone: ['1', '7'],
      provinceUnavailable: ['8'],
      townUnavailable: ['10'],
      stockShort: ['11'],
      locationShort: ['15'],
      carrierAuthFailed: ['12'],
      carrierRateLimited: ['13'],
      senderBalanceRequired: ['14'],
    });
    expect(result.failureReasons).toHaveLength(11);
    expect(result.failureReasons).toContainEqual({
      codOrderId: '6',
      reason: 'carrierRejected',
      detail: 'Unknown street',
    });
  });

  it('says nothing of an order that is no longer visible', () => {
    // Act
    const result = batchResultOf(BATCH, (id) => id === '3');

    // Assert
    expect(result).toMatchObject({ dispatchedOrders: ['3'], pending: [], nonDispatchedOrders: [], failureReasons: [] });
  });
});
