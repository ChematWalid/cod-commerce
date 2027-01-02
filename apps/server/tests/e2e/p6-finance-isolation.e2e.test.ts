import {
  CARRIER_ROUTES,
  type CarrierCashSummaryView,
  type CarrierChargesView,
  type CollectionsView,
  type CompensationsView,
  FINANCE_ROUTES as R,
  type LedgerPageView,
  type RefundsView,
  type WalletsView,
} from '@cod/shared';
import { expect } from 'vitest';
import { connectBody } from '../isolation/carriers-sweep';
import { asOwner } from '../isolation/carriers-world';
import { KEY_OF_NO_ORDER_HELD, OPEN_CHARGES } from '../isolation/finance-collections-sweep';
import { FINANCE_SWEEP, once } from '../isolation/finance-operations';
import { type FinanceRows, UNKNOWN_FINANCE_ROWS } from '../isolation/finance-rows';
import { PROFIT_SWEEP } from '../isolation/profit-operations';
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

async function seedRefund(sql: Sql, businessId: string, storeId: string, carrierId: string): Promise<string> {
  const [refundId, proposalId] = [String(BigInt(carrierId) + 2n), String(BigInt(carrierId) + 3n)];
  await sql(
    `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "dueAt", "createdAt")
       VALUES ($1, $2, $3, 'buyer-refund', $3, now(), now())`,
    [businessId, storeId, refundId],
  );
  await sql(
    `INSERT INTO finance_due_entry ("businessId", "storeId", id, "dueId", sequence, kind, amount, "occurredAt", "createdAt")
       VALUES ($1, $2, $3, $4, 1, 'proposal', 500, now(), now())`,
    [businessId, storeId, proposalId, refundId],
  );
  return refundId;
}

async function seedCompensation(sql: Sql, businessId: string, storeId: string, carrierId: string): Promise<string> {
  const compensationId = String(BigInt(carrierId) + 4n);
  await sql(
    `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "parcelId", "endId", "carrierAccountId",
       "dueAt", "createdAt") VALUES ($1, $2, $3, 'carrier-compensation', $3, $3, $3, $4, now(), now())`,
    [businessId, storeId, compensationId, carrierId],
  );
  return compensationId;
}

describeP5Sweep<FinanceRows>(
  'P6 isolation: wallets, their entries and the charges of carriers stay inside their business',
  {
    suite: 'p6-finance-isolation',
    port: E2E_PORTS.p6FinanceIsolation,
    sweep: [...FINANCE_SWEEP, ...PROFIT_SWEEP],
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
      'finance.refunds.view',
      'finance.refunds.record',
      'finance.refunds.correct',
      'finance.compensations.record',
      'finance.compensations.correct',
      'finance.expenses.view',
      'finance.profit.view',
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
      refunds: of('finance_due'),
      refundEntries: of('finance_due_entry'),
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
        ...{
          businessId,
          storeId: business.stores[0].id,
          walletId,
          walletName,
          otherWalletId,
          carrierId,
          feeId,
          paymentId,
        },
        collectionId,
        refundId: await seedRefund(sql, businessId, business.stores[0].id, carrierId),
        compensationId: await seedCompensation(sql, businessId, business.stores[0].id, carrierId),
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
      const refunds = (await asOwner(http, business, 'GET', { path: R.refunds })) as unknown as RefundsView;
      expect(refunds).toMatchObject({ rows: [{ id: own.refundId, proposed: 500, left: 500 }], total: '500' });
      const compensations = (await asOwner(http, business, 'GET', {
        path: R.compensations,
      })) as unknown as CompensationsView;
      expect(compensations).toMatchObject({
        rows: [{ id: own.compensationId, carrierAccountId: own.carrierId, amount: null, goodsCost: null }],
        total: '0',
      });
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
