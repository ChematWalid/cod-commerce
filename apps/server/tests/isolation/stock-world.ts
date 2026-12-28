import { ORDER_DISPATCH, type OrderDispatchPort, type ParcelMove } from '@cod/plugin-order-ops';
import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import type { INestApplicationContext } from '@nestjs/common';
import {
  isGraphQlErrorResult,
  OrderService,
  type OrderState,
  ProductVariantService,
  type RequestContext,
  RequestContextService,
  TransactionalConnection,
} from '@vendure/core';
import type { MigrationInterface } from 'typeorm';
import { vi } from 'vitest';
import { aVariant, type IntakeBusiness, type IntakeWorldPorts, placeIn, sqlOf } from './intake-world';

type VariantChange = Parameters<ProductVariantService['update']>[1][number];
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
const COUNTED = 'TRUE' as VariantChange['trackInventory'];

export interface StockLevelRow {
  readonly variantId: string;
  readonly onHand: number;
  readonly allocated: number;
}

export interface StockOrder {
  readonly business: IntakeBusiness;
  readonly codOrderId: string;
  readonly orderId: string;
}

const storeContext = (app: INestApplicationContext, business: IntakeBusiness): Promise<RequestContext> =>
  app.get(RequestContextService).create({ apiType: 'admin', channelOrToken: business.channelToken });

export async function aCountedVariant(
  app: INestApplicationContext,
  business: IntakeBusiness,
  stockOnHand: number,
): Promise<string> {
  const ctx = await storeContext(app, business);
  const variantId = await aVariant(app, Number(ctx.channelId), `Counted${business.label}`, 2_500);
  const change = { id: Number(variantId), trackInventory: COUNTED, stockOnHand };
  await app
    .get(TransactionalConnection)
    .withTransaction(ctx, (inTransaction) => app.get(ProductVariantService).update(inTransaction, [change]));
  return variantId;
}

export const levelsOf = (app: INestApplicationContext): Promise<StockLevelRow[]> =>
  sqlOf(app)<StockLevelRow>(
    `SELECT "productVariantId"::text AS "variantId", "stockOnHand" AS "onHand", "stockAllocated" AS allocated
     FROM stock_level ORDER BY "productVariantId"`,
  );

export const movementsOf = async (app: INestApplicationContext, order: StockOrder): Promise<string[]> => {
  const rows = await sqlOf(app)<{ type: string }>(
    `SELECT m.type FROM stock_movement m JOIN order_line l ON l.id = m."orderLineId"
     WHERE l."orderId" = $1 AND m."productVariantId" = l."productVariantId" ORDER BY m.id`,
    [order.orderId],
  );
  return rows.map(({ type }) => type);
};

export async function placeOrder(
  ports: IntakeWorldPorts,
  business: IntakeBusiness,
  spec: { readonly variantId: string; readonly phone: string; readonly quantity: number },
): Promise<StockOrder> {
  const { phone, quantity, variantId } = spec;
  const { id: codOrderId } = await placeIn(ports, { ...business, variantId }, { phone, quantity });
  const [row] = await sqlOf(ports.app())<{ orderId: string }>(
    'SELECT "orderId"::text AS "orderId" FROM cod_order WHERE id = $1',
    [codOrderId],
  );
  if (row === undefined) throw new Error(`order ${codOrderId} is missing`);
  return { business, codOrderId, orderId: row.orderId };
}

export async function moveOrder(app: INestApplicationContext, order: StockOrder, to: OrderState): Promise<void> {
  const ctx = await storeContext(app, order.business);
  const moved = await app.get(OrderService).transitionToState(ctx, order.orderId, to);
  if (isGraphQlErrorResult(moved)) throw new Error(`${to} refused: ${moved.transitionError}`);
}

export async function inBusiness<T>(
  app: INestApplicationContext,
  business: IntakeBusiness,
  work: (scope: TenantScope) => Promise<T>,
): Promise<T> {
  const caller = await app.get(RequestContextService).create({ apiType: 'admin' });
  const businessId = toBusinessId(business.businessId);
  return app.get(TenantTransaction).run(caller, { businessId }, (ctx) => work(new RequestTenantScope(ctx, businessId)));
}

export async function dispatchOrder(app: INestApplicationContext, order: StockOrder): Promise<ParcelMove> {
  const { business, codOrderId } = order;
  const target = { codOrderId, storeId: business.storeId };
  const port = app.get<OrderDispatchPort>(ORDER_DISPATCH);
  return inBusiness(app, business, async (scope) => {
    const opening = await port.open(scope, target);
    if (opening.kind !== 'opened') throw new Error(`dispatch refused: ${opening.reason}`);
    const opened = { ...target, fulfilmentId: opening.fulfilmentId };
    await port.ship(scope, { ...opened, trackingNumber: `TRK-${codOrderId}` });
    return { ...opened, actor: { actorKind: 'system' } };
  });
}

export const undispatchOrder = (app: INestApplicationContext, business: IntakeBusiness, move: ParcelMove) =>
  inBusiness(app, business, (scope) => app.get<OrderDispatchPort>(ORDER_DISPATCH).undispatch(scope, move));

const readsStockLocation = (statement: string): boolean => /"stock_location(_channels_channel)?"/.test(statement);

const rowsIn = (result: unknown): number => {
  const records = Array.isArray(result) ? result : (result as { records?: unknown[] }).records;
  return records?.length ?? 0;
};

export function recordStockLocationReads(app: INestApplicationContext): {
  readonly rowsPerRead: readonly number[];
  readonly stop: () => void;
} {
  const rowsPerRead: number[] = [];
  const { driver } = app.get(TransactionalConnection).rawConnection;
  const createQueryRunner = driver.createQueryRunner.bind(driver);
  const spy = vi.spyOn(driver, 'createQueryRunner').mockImplementation((mode) => {
    const runner = createQueryRunner(mode);
    const query = runner.query.bind(runner) as (...args: unknown[]) => Promise<unknown>;
    const recording = async (...args: unknown[]): Promise<unknown> => {
      const result = await query(...args);
      if (readsStockLocation(String(args[0]))) rowsPerRead.push(rowsIn(result));
      return result;
    };
    return Object.assign(runner, { query: recording });
  });
  return {
    rowsPerRead,
    stop: () => {
      spy.mockRestore();
    },
  };
}

export async function runMigrationStep(
  app: INestApplicationContext,
  migration: MigrationInterface,
  step: 'up' | 'down',
): Promise<void> {
  const runner = app.get(TransactionalConnection).rawConnection.createQueryRunner();
  try {
    await runner.startTransaction();
    await migration[step](runner);
    await runner.commitTransaction();
  } catch (error: unknown) {
    await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
  }
}
