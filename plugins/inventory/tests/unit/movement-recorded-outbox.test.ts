import type { OutboxService } from '@cod/plugin-platform-outbox';
import { stockMovementRecordedPayloadSchema, toBusinessId, validateOutboxPayload } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { RecordedMovement } from '../../domain/ports/movement-recorder.port';
import { MovementRecordedOutbox } from '../../infrastructure/movement-recorded.outbox';

const SCOPE = { businessId: toBusinessId('7') };
const ENTERED_AT = new Date('2027-01-01T09:00:00.000Z');
const counted: RecordedMovement = {
  ...{ id: '9', productId: '8', recordedAt: new Date('2027-01-02T09:00:00.000Z'), isAlreadyPaid: false },
  ...{ reason: 'stock_count', bucket: 'shelf', direction: 'none', quantity: 0, unitCost: 400, actorId: 1 },
  item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'KAF-1' },
  links: { locationId: '5' },
};

async function readBack(movement: RecordedMovement) {
  const sent: unknown[] = [];
  const add: OutboxService['add'] = (_scope, { payload }) => {
    sent.push(stockMovementRecordedPayloadSchema.parse(validateOutboxPayload(payload)));
    return Promise.resolve({ id: '1', createdAt: ENTERED_AT.toISOString() });
  };
  await new MovementRecordedOutbox({ add }).recorded(SCOPE, movement);
  return sent;
}

describe('the event of a stock movement', () => {
  it('tells which entry is corrected, when it was made and by how many units, in a payload the outbox takes', async () => {
    const corrects = { movementId: '1', recordedAt: ENTERED_AT, units: -90, isAlreadyPaid: false };

    expect(await readBack({ ...counted, reason: 'entry_corrected', corrects })).toMatchObject([
      {
        ...{ movementId: '9', quantity: 0, unitCost: 400 },
        corrects: { ...corrects, recordedAt: ENTERED_AT.toISOString() },
      },
    ]);
  });

  it('corrects nothing for any other movement', async () => {
    expect(await readBack(counted)).toMatchObject([{ corrects: null }]);
  });
});
