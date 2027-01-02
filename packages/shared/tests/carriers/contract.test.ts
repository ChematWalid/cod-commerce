import { describe, expect, it } from 'vitest';
import {
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  DISPATCH_REASONS,
  DURABLE_JOB_KINDS,
  DomainError,
  OUTBOX_TOPICS,
  PARCEL_STATES,
  CARRIER_TRACKING_STATUSES,
  TRACKING_STATUSES,
  carrierAccountCreateSchema,
  carrierAccountUpdateSchema,
  carrierRefundRatesSchema,
  dispatchBatchResultSchema,
  dispatchRequestSchema,
  durableJobId,
  orderCarrierUpdateSchema,
  orderDispatchedPayloadSchema,
  validateOutboxPayload,
} from '../../src';

const ids = (count: number): string[] => Array.from({ length: count }, (_, i) => String(i + 1));

const emptyResult = {
  dispatchBatchId: '9',
  dispatchedOrders: [],
  nonDispatchedOrders: ['1'],
  wrongPhone: [],
  provinceUnavailable: [],
  townUnavailable: [],
  stockShort: [],
  locationShort: [],
  carrierAuthFailed: [],
  carrierRateLimited: [],
  senderBalanceRequired: [],
  validationQueued: [],
  failureReasons: [{ codOrderId: '1', reason: 'carrierNoAnswer', detail: 'outdated' }],
  pending: [],
};

describe('carrier vocabularies', () => {
  it('keeps parcel states and tracking statuses apart (D5108)', () => {
    expect(PARCEL_STATES).toEqual(['dispatching', 'dispatched', 'failed', 'undispatched']);
    expect(CARRIER_TRACKING_STATUSES).toEqual([
      'awaiting-validation',
      'to-desk',
      'in-desk',
      'in-transit',
      'arrived-at-province',
      'out-for-delivery',
      'suspended',
      'delivery-failed',
      'returning',
      'delivered',
      'returned',
    ]);
  });

  it('knows a lost parcel as a stage no carrier may report (D6124)', () => {
    expect(TRACKING_STATUSES).toEqual([...CARRIER_TRACKING_STATUSES, 'lost']);
  });

  it('registers the topic and the job kind', () => {
    expect(OUTBOX_TOPICS).toContain('order.dispatched');
    expect(durableJobId(DURABLE_JOB_KINDS.dispatch, '7301')).toBe('dsp-7301');
    expect(durableJobId(DURABLE_JOB_KINDS.parcelAction, '7301')).toBe('pac-7301');
  });
});

describe('dispatch schemas', () => {
  it('takes 1 to 100 distinct ids', () => {
    expect(dispatchRequestSchema.safeParse({ ids: ids(100), agentId: '7', retryUnanswered: true }).success).toBe(true);
    for (const bad of [[], ids(101), ['1', '1']]) {
      expect(dispatchRequestSchema.safeParse({ ids: bad }).success).toBe(false);
    }
  });

  it('takes the location the parcels leave from', () => {
    expect(dispatchRequestSchema.safeParse({ ids: ['1'], locationId: '7' }).success).toBe(true);
    expect(dispatchRequestSchema.safeParse({ ids: ['1'], locationId: 'Depot' }).success).toBe(false);
  });

  it('says where the units of a short order are', () => {
    const short = { codOrderId: '1', reason: 'locationShort', detail: null };
    const unitsAt = [{ item: 'Kaftan', location: 'Depot', quantity: 2 }];
    const result = { ...emptyResult, locationShort: ['1'], failureReasons: [{ ...short, unitsAt }] };

    expect(dispatchBatchResultSchema.parse(result)).toEqual(result);
  });

  it('refuses an unknown reason in a batch result', () => {
    expect(dispatchBatchResultSchema.parse(emptyResult)).toEqual(emptyResult);
    const bad = { ...emptyResult, failureReasons: [{ codOrderId: '1', reason: 'nope', detail: null }] };
    expect(dispatchBatchResultSchema.safeParse(bad).success).toBe(false);
    expect(DISPATCH_REASONS).toEqual(
      expect.arrayContaining([
        'carrierRateLimited',
        'noCarrier',
        'partlyFulfilled',
        'carrierNotReady',
        'businessSuspended',
        'locationShort',
        'locationInDoubt',
        'resendNotAllowed',
      ]),
    );
  });

  it('accepts an order.dispatched payload that the outbox can carry', () => {
    const payload = orderDispatchedPayloadSchema.parse({
      codOrderId: '1',
      orderId: '2',
      storeId: '3',
      parcelId: '4',
      carrierAccountId: '5',
      system: 'private-courier',
      trackingNumber: 'A-1001',
      dispatchedAt: '2026-12-22T10:00:00.000Z',
    });
    expect(() => validateOutboxPayload(payload)).not.toThrow();
  });
});

describe('account request schemas', () => {
  const account = {
    system: 'private-courier',
    name: 'Karim',
    autoValidate: false,
    writeOpeningNote: true,
    openingAllowed: false,
    fields: { courier: '7301' },
  };

  it('takes an account and refuses unknown keys and negative fees', () => {
    expect(carrierAccountCreateSchema.safeParse(account).success).toBe(true);
    expect(carrierAccountCreateSchema.safeParse({ ...account, name: undefined }).success).toBe(true);
    expect(carrierAccountCreateSchema.safeParse({ ...account, businessId: '1' }).success).toBe(false);
    expect(carrierAccountCreateSchema.safeParse({ ...account, overweightRate: -1 }).success).toBe(false);
  });

  it.each(['Ka\u0000rim', 'Karim\ud800', 'Ka\nrim'])('refuses the account name %j, on connect and edit', (name) => {
    expect(carrierAccountCreateSchema.safeParse({ ...account, name }).success).toBe(false);
    expect(carrierAccountUpdateSchema.safeParse({ name }).success).toBe(false);
  });

  it('never lets an edit change the system', () => {
    expect(carrierAccountUpdateSchema.safeParse({ name: 'New' }).success).toBe(true);
    expect(carrierAccountUpdateSchema.safeParse({ system: 'other' }).success).toBe(false);
  });

  it('takes refund rates and an order carrier, both clearable', () => {
    expect(carrierRefundRatesSchema.safeParse({ home: 200, desk: null }).success).toBe(true);
    expect(carrierRefundRatesSchema.safeParse({ home: 1.5, desk: null }).success).toBe(false);
    expect(orderCarrierUpdateSchema.safeParse({ agentId: null }).success).toBe(true);
  });
});

describe('carrier errors', () => {
  it('are typed domain errors with a fixed message', () => {
    const errors = [
      new CarrierUnavailableError(),
      new CarrierNoAnswerError(),
      new CarrierAuthError(),
      new CarrierRateLimitedError(12),
    ];

    for (const error of errors) expect(error).toBeInstanceOf(DomainError);
    expect(errors.map((error) => error.code)).toEqual([
      'carriers.unavailable',
      'carriers.no-answer',
      'carriers.auth-failed',
      'carriers.rate-limited',
    ]);
    expect(new CarrierRateLimitedError(12).retryAfterSeconds).toBe(12);
    expect(new CarrierRateLimitedError(null).retryAfterSeconds).toBeNull();
  });
});
