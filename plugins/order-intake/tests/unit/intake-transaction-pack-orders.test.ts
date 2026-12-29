import { describe, expect, it } from 'vitest';
import { IntakeTransaction } from '../../application/intake-transaction';
import { aDraft } from '../support/intake-fixtures';
import { aHoldClaim, aPlacement } from '../support/placement-fixtures';
import { A_CONTEXT, recordingTransactionPorts } from '../support/recording-ports';

const contents = [{ variantId: '31', quantity: 1 }];
const aPackDraft = aDraft({ orderItems: [{ variantId: '7', quantity: 1, contents }] });

function counting(ports = recordingTransactionPorts([])) {
  const channels: string[] = [];
  const packOrders = { placed: (_ctx: unknown, channel: string) => Promise.resolve(void channels.push(channel)) };
  return { channels, transaction: new IntakeTransaction({ ...ports, packOrders }) };
}

describe('which placements count as a pack order', () => {
  it('an order with a pack, once, by its channel', async () => {
    const { channels, transaction } = counting();

    await transaction.place(A_CONTEXT, { ...aPlacement(), draft: aPackDraft, channel: 'dashboard' });

    expect(channels).toEqual(['dashboard']);
  });

  it('no order without a pack, and no submit that placed none', async () => {
    const plain = counting();
    const repeated = counting(recordingTransactionPorts([], aHoldClaim('another-device', 1_000)));

    await plain.transaction.place(A_CONTEXT, aPlacement());
    const outcome = await repeated.transaction.place(A_CONTEXT, { ...aPlacement(), draft: aPackDraft });

    expect(outcome.kind).toBe('claimed');
    expect([plain.channels, repeated.channels]).toEqual([[], []]);
  });
});
