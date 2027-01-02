import { describe, expect, it } from 'vitest';
import {
  correctedStockEntryTextOf,
  DOMAIN_EVENT_NAMES,
  EVENT_STOCK_REASONS,
  isCountReason,
  isOutboxTopic,
  MANUAL_STOCK_REASONS,
  STOCK_REASONS,
  type StockMovementRecordedPayload,
  stockMovementRecordedPayloadSchema,
  validateOutboxPayload,
} from '../../src';

const ID = '9223372036854775807';

const movement: StockMovementRecordedPayload = {
  movementId: ID as StockMovementRecordedPayload['movementId'],
  storeId: ID as StockMovementRecordedPayload['storeId'],
  itemType: 'variant',
  itemId: '2147483647',
  itemName: 'ق'.repeat(200),
  productId: '2147483647',
  bucket: 'carrier',
  direction: 'out',
  quantity: 0,
  unitCost: Number.MAX_SAFE_INTEGER,
  reason: 'missing_written_off',
  isAlreadyPaid: false,
  codOrderId: ID as StockMovementRecordedPayload['codOrderId'],
  parcelId: ID as StockMovementRecordedPayload['parcelId'],
  returnId: ID as StockMovementRecordedPayload['returnId'],
  locationId: ID as StockMovementRecordedPayload['locationId'],
  corrects: null,
  recordedAt: '2026-12-28T10:00:00.000Z',
};

describe('stock.movement_recorded (D6123)', () => {
  it('is an outbox topic', () => {
    expect(isOutboxTopic(DOMAIN_EVENT_NAMES.StockMovementRecorded)).toBe(true);
  });

  it('carries the longest Arabic item name inside the outbox limit and reads it back whole', () => {
    const payload = validateOutboxPayload(stockMovementRecordedPayloadSchema.parse(movement));

    expect(stockMovementRecordedPayloadSchema.parse(payload)).toEqual(movement);
  });

  it('carries a movement of no product, order, parcel, return or cost', () => {
    const bare = { productId: null, codOrderId: null, parcelId: null, returnId: null, unitCost: null };

    expect(stockMovementRecordedPayloadSchema.safeParse({ ...movement, ...bare }).success).toBe(true);
  });

  it('reads a movement from before locations as one of no location', () => {
    expect(stockMovementRecordedPayloadSchema.parse({ ...movement, locationId: undefined })).toEqual({
      ...movement,
      locationId: null,
    });
  });

  it('reads an event that does not say if the goods are already paid as not paid', () => {
    expect(stockMovementRecordedPayloadSchema.parse({ ...movement, isAlreadyPaid: undefined })).toEqual(movement);
  });

  it('reads an event from before corrections as one that corrects nothing', () => {
    expect(stockMovementRecordedPayloadSchema.parse({ ...movement, corrects: undefined })).toEqual(movement);
  });

  it.each([true, false])('carries which entry a correction is of and by how many units (paid: %s)', (isAlreadyPaid) => {
    const corrects = { movementId: ID, recordedAt: '2026-12-28T10:00:00.000Z', units: -90, isAlreadyPaid };
    const sent = { ...movement, reason: 'entry_corrected', corrects: correctedStockEntryTextOf(corrects) };

    const read = stockMovementRecordedPayloadSchema.parse(validateOutboxPayload(sent));

    expect(read).toEqual({ ...sent, corrects });
  });

  it.each(['', 'x', `${ID},yesterday,-90,false`, `${ID},2026-12-28T10:00:00.000Z,1.5,false`])(
    'refuses a correction of an entry nobody can read: %j',
    (corrects) => {
      expect(stockMovementRecordedPayloadSchema.safeParse({ ...movement, corrects }).success).toBe(false);
    },
  );

  it('leaves out a field it does not know', () => {
    expect(stockMovementRecordedPayloadSchema.parse({ ...movement, ...{ note: 'x' } })).toEqual(movement);
  });

  it.each([
    ['a negative quantity', { quantity: -1 }],
    ['a fractional quantity', { quantity: 1.5 }],
    ['a fractional cost', { unitCost: 99.5 }],
    ['a negative cost', { unitCost: -1 }],
    ['an unknown reason', { reason: 'sold' }],
    ['a name over 200 characters', { itemName: 'a'.repeat(201) }],
    ['an item id that is not digits', { itemId: 'T_1' }],
  ])('refuses %s', (_label, change) => {
    expect(stockMovementRecordedPayloadSchema.safeParse({ ...movement, ...change }).success).toBe(false);
  });

  it('knows the reasons of members and of events', () => {
    expect(STOCK_REASONS).toEqual([...MANUAL_STOCK_REASONS, ...EVENT_STOCK_REASONS]);
    expect(isCountReason('entry_corrected')).toBe(false);
    expect(new Set(STOCK_REASONS).size).toBe(22);
    expect(STOCK_REASONS).toEqual(expect.arrayContaining(['found_after_count', 'never_sent_after_count']));
  });
});
