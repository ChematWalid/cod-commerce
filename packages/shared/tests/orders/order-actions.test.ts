import { describe, expect, it } from 'vitest';
import {
  CANCEL_NOTE_MAX_LENGTH,
  CARRIER_SILENCE_DAYS,
  ENDED_PARCEL_CHECKS,
  ORDER_BULK_MAX,
  ORDER_COMMENT_MAX_LENGTH,
  SCHEDULE_MAX_DAYS_AHEAD,
  STATUS_NAME_MAX_LENGTH,
  bulkStatusBodySchema,
  cancelOrderRequestSchema,
  cancelReasonCreateSchema,
  cancelReasonPatchSchema,
  customStatusCreateSchema,
  customStatusPatchSchema,
  orderCommentRequestSchema,
  orderSettingsSchema,
  scheduleOrderRequestSchema,
  setOrderStatusRequestSchema,
} from '../../src/index';

const DAY_MS = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();

describe('cancel request', () => {
  it('accepts an empty body, a reason and a note', () => {
    expect(cancelOrderRequestSchema.safeParse({}).success).toBe(true);
    expect(cancelOrderRequestSchema.safeParse({ cancelReasonId: '42', note: ' late ' }).data).toEqual({
      cancelReasonId: '42',
      note: 'late',
    });
  });

  it('refuses an unknown key, a bad id and a too long note', () => {
    expect(cancelOrderRequestSchema.safeParse({ reason: 'x' }).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse({ cancelReasonId: 42 }).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse({ note: 'x'.repeat(CANCEL_NOTE_MAX_LENGTH + 1) }).success).toBe(false);
  });
});

describe('schedule request', () => {
  it('accepts a future date', () => {
    expect(scheduleOrderRequestSchema.safeParse({ scheduleDate: inDays(1) }).success).toBe(true);
  });

  it('refuses a past date, a far date, a non-ISO date and an unknown key', () => {
    expect(scheduleOrderRequestSchema.safeParse({ scheduleDate: inDays(-1) }).success).toBe(false);
    expect(scheduleOrderRequestSchema.safeParse({ scheduleDate: inDays(SCHEDULE_MAX_DAYS_AHEAD + 1) }).success).toBe(
      false,
    );
    expect(scheduleOrderRequestSchema.safeParse({ scheduleDate: 'tomorrow' }).success).toBe(false);
    expect(scheduleOrderRequestSchema.safeParse({ scheduleDate: inDays(1), x: 1 }).success).toBe(false);
  });
});

describe('set status and comment requests', () => {
  it('accepts a status name and a comment body', () => {
    expect(setOrderStatusRequestSchema.safeParse({ status: 'pending' }).success).toBe(true);
    expect(orderCommentRequestSchema.safeParse({ body: 'Called twice\nno answer' }).success).toBe(true);
  });

  it('refuses empty, too long or control-character text', () => {
    expect(setOrderStatusRequestSchema.safeParse({ status: ' ' }).success).toBe(false);
    expect(setOrderStatusRequestSchema.safeParse({ status: 'x'.repeat(STATUS_NAME_MAX_LENGTH + 1) }).success).toBe(
      false,
    );
    expect(setOrderStatusRequestSchema.safeParse({ status: 'a\u0000b' }).success).toBe(false);
    expect(orderCommentRequestSchema.safeParse({ body: 'x'.repeat(ORDER_COMMENT_MAX_LENGTH + 1) }).success).toBe(false);
  });

  it('refuses a lone surrogate in any text field', () => {
    const lone = 'a\uD800b';
    expect(orderCommentRequestSchema.safeParse({ body: lone }).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse({ note: lone }).success).toBe(false);
    expect(customStatusCreateSchema.safeParse({ name: lone, color: 'red' }).success).toBe(false);
    expect(customStatusCreateSchema.safeParse({ name: 'A', color: 'red', description: lone }).success).toBe(false);
    expect(orderCommentRequestSchema.safeParse({ body: 'emoji 😀 ok' }).success).toBe(true);
  });

  it('refuses a bidi override in a custom status description', () => {
    expect(customStatusCreateSchema.safeParse({ name: 'A', color: 'red', description: 'x‮y' }).success).toBe(false);
    expect(customStatusPatchSchema.safeParse({ description: 'x⁦y' }).success).toBe(false);
  });
});

describe('custom status and cancel reason settings', () => {
  it('fills the defaults of a new custom status', () => {
    expect(customStatusCreateSchema.parse({ name: 'No answer x2', color: 'amber' })).toEqual({
      name: 'No answer x2',
      description: '',
      color: 'amber',
      kind: 'order',
      isActive: true,
    });
  });

  it('refuses a hex colour, an unknown kind and an empty patch', () => {
    expect(customStatusCreateSchema.safeParse({ name: 'A', color: '#ff0000' }).success).toBe(false);
    expect(customStatusCreateSchema.safeParse({ name: 'A', color: 'red', kind: 'tracking' }).success).toBe(false);
    expect(customStatusPatchSchema.safeParse({}).success).toBe(false);
    expect(customStatusPatchSchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it('refuses to change a custom status kind once created, since orders may hold it', () => {
    expect(customStatusPatchSchema.safeParse({ kind: 'label' }).success).toBe(false);
  });

  it('refuses a custom status named like an API status, which a set-status would route instead', () => {
    for (const name of ['pending', 'confirmed', 'canceled', 'dispatched', ' returned ']) {
      expect(customStatusCreateSchema.safeParse({ name, color: 'red' }).success).toBe(false);
      expect(customStatusPatchSchema.safeParse({ name }).success).toBe(false);
    }
    expect(customStatusCreateSchema.safeParse({ name: 'Pending callback', color: 'red' }).success).toBe(true);
  });

  it('validates cancel reasons the same way', () => {
    expect(cancelReasonCreateSchema.parse({ name: 'Too far', color: 'gray' })).toEqual({
      name: 'Too far',
      color: 'gray',
      askForNote: false,
    });
    expect(cancelReasonPatchSchema.safeParse({}).success).toBe(false);
    expect(cancelReasonPatchSchema.safeParse({ archived: true }).success).toBe(false);
  });

  it('never lets a business choose fewer silent days than an ended parcel is asked about in', () => {
    const askedEveryDays = ENDED_PARCEL_CHECKS.everySeconds / 86_400;

    expect(askedEveryDays).toBe(2);
    expect(CARRIER_SILENCE_DAYS.min).toBe(3);
    expect(CARRIER_SILENCE_DAYS.min).toBeGreaterThan(askedEveryDays);
  });

  it('takes the order settings, nothing else, and silent days within their limits', () => {
    const days = (carrierSilenceDays: number | null) => ({
      ...{ requireCancelReason: true, useLabelStatuses: false, carrierSilenceDays },
    });
    const { min, max } = CARRIER_SILENCE_DAYS;
    expect([null, min, max, min - 1, max + 1, 1.5].map((n) => orderSettingsSchema.safeParse(days(n)).success)).toEqual([
      ...[true, true, true, false, false, false],
    ]);
    expect(orderSettingsSchema.safeParse({ requireCancelReason: true, useLabelStatuses: false }).success).toBe(true);
    expect(orderSettingsSchema.safeParse({ requireCancelReason: true }).success).toBe(false);
  });
});

describe('bulk status request', () => {
  const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => String(index + 1));

  it('takes 1 to ORDER_BULK_MAX ids with a status, and a cancel with its reason and note', () => {
    expect(bulkStatusBodySchema.safeParse({ ids: ids(ORDER_BULK_MAX), status: 'confirmed' }).success).toBe(true);
    expect(
      bulkStatusBodySchema.safeParse({ ids: ['7'], status: 'canceled', cancelReasonId: '42', note: ' late ' }).data,
    ).toEqual({ ids: ['7'], status: 'canceled', cancelReasonId: '42', note: 'late' });
  });

  it('refuses no ids, too many, a non-decimal id, an unknown key, and a reason on any status but canceled', () => {
    expect(bulkStatusBodySchema.safeParse({ ids: [], status: 'confirmed' }).success).toBe(false);
    expect(bulkStatusBodySchema.safeParse({ ids: ids(ORDER_BULK_MAX + 1), status: 'confirmed' }).success).toBe(false);
    expect(bulkStatusBodySchema.safeParse({ ids: ['0x1'], status: 'confirmed' }).success).toBe(false);
    expect(bulkStatusBodySchema.safeParse({ ids: [7], status: 'confirmed' }).success).toBe(false);
    expect(bulkStatusBodySchema.safeParse({ ids: ['7'], status: 'confirmed', x: 1 }).success).toBe(false);
    expect(bulkStatusBodySchema.safeParse({ ids: ['7'], status: 'confirmed', cancelReasonId: '42' }).success).toBe(
      false,
    );
    expect(bulkStatusBodySchema.safeParse({ ids: ['7'], status: 'pending', note: 'x' }).success).toBe(false);
  });
});
