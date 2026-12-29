import type { LineProblemReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import { aDraft } from '../support/intake-fixtures';
import { aPlacement, SCOPE } from '../support/placement-fixtures';
import { A_CONTEXT, A_HOLD_ID, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

function placingWhatIsStopped(placement: Placement, reason: LineProblemReason = 'sold-out') {
  const steps: StepLog = [];
  const asked: unknown[] = [];
  const transaction = new IntakeTransaction({
    ...recordingTransactionPorts(steps),
    products: {
      problemsOf: (_ctx, scope, lines) => {
        asked.push([scope, lines.map(({ variantId, quantity }) => [variantId, quantity])]);
        return Promise.resolve(lines.map(({ variantId }) => ({ variantId, reason })));
      },
    },
  });
  return { steps, asked, placed: transaction.place(A_CONTEXT, placement) };
}

describe('placing a product whose orders are stopped', () => {
  it.each(['sold-out', 'too-few-left'] as const)(
    "refuses a buyer's order (%s) before it writes anything",
    async (reason) => {
      const placement = aPlacement();
      const { steps, asked, placed } = placingWhatIsStopped(placement, reason);

      await expect(placed).rejects.toMatchObject({ stockShortfall: true });

      expect(asked).toEqual([[SCOPE, placement.token.lines.map(({ variantId, quantity }) => [variantId, quantity])]]);
      expect(steps).not.toContain('ensureGuest');
    },
  );

  it("asks for the products in a buyer's pack too", async () => {
    const contents = [{ variantId: '31', quantity: 2 }];
    const draft = aDraft({ orderItems: [{ variantId: '7', quantity: 1, contents }] });
    const { asked, placed } = placingWhatIsStopped({ ...aPlacement(), draft });

    await expect(placed).rejects.toMatchObject({ stockShortfall: true });

    expect(asked).toEqual([
      [
        SCOPE,
        [
          ['7', 1],
          ['31', 2],
        ],
      ],
    ]);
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
