import { describe, expect, it } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import { aPlacement, SCOPE } from '../support/placement-fixtures';
import { A_CONTEXT, A_HOLD_ID, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

function placingWhatIsStopped(placement: Placement) {
  const steps: StepLog = [];
  const asked: unknown[] = [];
  const transaction = new IntakeTransaction({
    ...recordingTransactionPorts(steps),
    products: {
      notOrderable: (_ctx, scope, variantIds) => {
        asked.push([scope, variantIds]);
        return Promise.resolve(variantIds);
      },
    },
  });
  return { steps, asked, placed: transaction.place(A_CONTEXT, placement) };
}

describe('placing a product whose orders are stopped', () => {
  it("refuses a buyer's order as short of stock, before it writes anything", async () => {
    const placement = aPlacement();
    const { steps, asked, placed } = placingWhatIsStopped(placement);

    await expect(placed).rejects.toMatchObject({ stockShortfall: true });

    expect(asked).toEqual([[SCOPE, placement.token.lines.map(({ variantId }) => variantId)]]);
    expect(steps).not.toContain('ensureGuest');
  });

  it.each([
    ['an order staff enter', { quoteHash: null, channel: 'dashboard' }],
    ['a held order staff release', { releasesHoldId: A_HOLD_ID }],
  ] as const)('leaves %s free', async (_case, change) => {
    const { asked, placed } = placingWhatIsStopped({ ...aPlacement(), ...change });

    await expect(placed).resolves.toMatchObject({ kind: 'placed' });

    expect(asked).toEqual([]);
  });
});
