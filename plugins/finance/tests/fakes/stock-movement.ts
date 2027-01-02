import { correctedStockEntryTextOf } from '@cod/shared';

export const MOVEMENT = {
  movementId: '61',
  storeId: '5',
  itemType: 'variant',
  itemId: '42',
  itemName: 'Kaftan',
  productId: '9',
  bucket: 'shelf',
  direction: 'in',
  quantity: 10,
  unitCost: 400,
  reason: 'received',
  isAlreadyPaid: false,
  codOrderId: null,
  parcelId: null,
  returnId: null,
  corrects: null,
  recordedAt: '2026-12-28T00:30:00+01:00',
} as const;

export const CORRECTION = {
  ...MOVEMENT,
  movementId: '71',
  reason: 'entry_corrected',
  direction: 'out',
  quantity: 9,
  corrects: { movementId: MOVEMENT.movementId, recordedAt: MOVEMENT.recordedAt, units: -9, isAlreadyPaid: false },
  recordedAt: '2027-01-02T09:00:00.000Z',
} as const;

export const CORRECTION_PAYLOAD = { ...CORRECTION, corrects: correctedStockEntryTextOf(CORRECTION.corrects) };
