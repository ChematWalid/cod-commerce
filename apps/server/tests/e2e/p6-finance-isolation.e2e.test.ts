import {
  CARRIER_ROUTES,
  type CarrierCashSummaryView,
  type CarrierChargesView,
  type CollectionsView,
  FINANCE_ROUTES as R,
  type LedgerPageView,
  type WalletsView,
} from '@cod/shared';
import { expect } from 'vitest';
import { connectBody } from '../isolation/carriers-sweep';
import { asOwner } from '../isolation/carriers-world';
import { KEY_OF_NO_ORDER_HELD, OPEN_CHARGES } from '../isolation/finance-collections-sweep';
import { FINANCE_SWEEP, once } from '../isolation/finance-operations';
import { type FinanceRows, UNKNOWN_FINANCE_ROWS } from '../isolation/finance-rows';
import type { Sql } from './support/p5-sweep-checks';
import { describeP5Sweep } from './support/p5-sweep-suite';
import { E2E_PORTS } from './support/ports';

const of = (table: string): string => `SELECT * FROM ${table} WHERE "businessId" = ANY($1::bigint[]) ORDER BY id`;

async function seedReturnFee(sql: Sql, businessId: string, carrierId: string): Promise<string> {
  const feeId = String(BigInt(carrierId) + 1n);
  await sql(
    `INSERT INTO carrier_charge_entry ("businessId", id, "carrierAccountId", kind, amount, "occurredAt", "createdAt")
       VALUES ($1, $2, $3, 'return-fee', 200, now() - interval '1 day', now())`,
    [businessId, feeId, carrierId],
  );
  return feeId;
}

describeP5Sweep<FinanceRows>(
  'P6 isolation: wallets, their entries and the charges of carriers stay inside their business',
  {
    suite: 'p6-finance-isolation',
    port: E2E_PORTS.p6FinanceIsolation,
    sweep: FINANCE_SWEEP,
    grants: [
      'finance.wallets.view',
      'finance.wallets.manage',
      'finance.wallets.correct',
      'finance.entries.record',
      'finance.transfers.record',
      'finance.carrier-cash.view',
      'finance.collections.record',
      'finance.carrier-charges.pay',
      'finance.carrier-balance.correct',
      'finance.collections.undo',
      'finance.settings.edit',
      'inventory.buy-prices',
    ],
    unknownRows: UNKNOWN_FINANCE_ROWS,
    statements: {
      wallets: of('wallet'),
      entries: of('wallet_transaction'),
      keys: of('finance_key'),
      charges: of('carrier_charge_entry'),
      collections: of('carrier_collection'),
      differences: of('carrier_collection_difference'),
      coverage: of('carrier_collection_order'),
      settings: of('finance_settings'),
    },
    seed: async ({ http, sql }, business) => {
      const { businessId } = business;
      const walletName = `Wallet ${business.label} ${businessId}`;
      const post = async (path: string, body: Readonly<Record<string, unknown>>): Promise<string> =>
        String((await asOwner(http, business, 'POST', { path, body: once(body) }))['id']);
      const walletId = await post(R.wallets, { name: walletName, currency: 'DZD' });
      const otherWalletId = await post(R.wallets, { name: 'Other', currency: 'DZD' });
      await post(R.movements, { kind: 'add-cash', walletId, amount: 500 });
      await asOwner(http, business, 'GET', { path: R.wallets });
      await asOwner(http, business, 'PUT', { path: R.settings, body: once({ returnFee: 300 }) });
      const account = connectBody(business.owner.administratorId, `Courier ${business.label}`);
      const carrierId = String(
        (await asOwner(http, business, 'POST', { path: CARRIER_ROUTES.accounts, body: account }))['id'],
      );
      const feeId = await seedReturnFee(sql, businessId, carrierId);
      const paymentId = await post(R.chargePayments.replace(':agentId', carrierId), { walletId, amount: 50 });
      const collectionId = await post(R.collections, {
        ...{ deliveryAgentId: carrierId, walletId, heldKey: KEY_OF_NO_ORDER_HELD, amount: 70, charges: 0 },
        differences: [{ category: 'before-tracking', amount: 70 }],
      });
      return {
        ...{ businessId, walletId, walletName, otherWalletId, carrierId, feeId, paymentId },
        collectionId,
      };
    },
    ownReads: async ({ http, business, own }) => {
      const listed = (await asOwner(http, business, 'GET', { path: R.wallets })) as unknown as WalletsView;
      const ledger = (await asOwner(http, business, 'GET', { path: R.transactions })) as unknown as LedgerPageView;

      expect(listed.wallets.map(({ id }) => id)).toEqual(expect.arrayContaining([own.walletId, own.otherWalletId]));
      expect(listed.wallets).toHaveLength(3);
      expect(ledger.rows.map(({ walletId }) => walletId)).toEqual([own.walletId, own.walletId, own.walletId]);
      const charges = (await asOwner(http, business, 'GET', {
        path: R.charges.replace(':agentId', own.carrierId),
      })) as unknown as CarrierChargesView;
      expect(charges).toMatchObject({ rows: [{ id: own.paymentId }, { id: own.feeId }], open: String(OPEN_CHARGES) });
      const payouts = (await asOwner(http, business, 'GET', { path: R.payouts })) as unknown as CollectionsView;
      expect(payouts.rows).toMatchObject([{ id: own.collectionId, receivedAmount: 70, walletId: own.walletId }]);
      const cash = (await asOwner(http, business, 'GET', {
        path: R.cashSummary,
      })) as unknown as CarrierCashSummaryView;
      expect(cash.carriers).toMatchObject([
        {
          carrierAccountId: own.carrierId,
          balance: `-${String(OPEN_CHARGES)}`,
          lastCollection: { id: own.collectionId },
        },
      ]);
    },
  },
);
