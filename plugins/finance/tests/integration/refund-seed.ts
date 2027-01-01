import type { ReturnLine } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import {
  caseDay,
  type CaseOrder,
  type CaseReturn,
  type Goods,
  type RefundStep,
} from '../../../returns/tests/fakes/refund-cases';
import type { FinanceKit } from './finance-kit';
import type { HeldOrdersKit } from './held-orders-kit';

const HERE = '2026-11-09T10:00:00Z';
const endedBy = (status: string, column?: 'deliveredAt' | 'returnedAt' | 'lostAt'): string =>
  [
    `status = '${status}'`,
    `"dispatchedAt" = ${status === 'Cancelled' ? 'NULL' : `'${HERE}'`}`,
    ...['deliveredAt', 'returnedAt', 'lostAt'].map((date) => `"${date}" = ${date === column ? `'${HERE}'` : 'NULL'}`),
  ].join(', ');
const ENDS: Readonly<Record<CaseOrder['end'], string>> = {
  delivered: endedBy('Delivered', 'deliveredAt'),
  away: endedBy('Shipped'),
  lost: endedBy('Returned', 'lostAt'),
  returned: endedBy('Returned', 'returnedAt'),
  cancelled: endedBy('Cancelled'),
};

const amountOf = (goods: Goods | undefined, unit: string): number => goods?.[unit] ?? 0;
const totalOf = ({ units, delivery, discount = 0 }: CaseOrder): number =>
  Object.values(units).reduce((sum, { total }) => sum + total, delivery - discount);

type Kit = Pick<FinanceKit, 'sql' | 'newId'> & Pick<HeldOrdersKit, 'placed'>;

export function refundSeed({ sql, newId, placed }: Kit, business: BusinessFixture) {
  const [{ id: storeId }] = business.stores;
  const ids = new Map<string, string>();
  const idOf = (key: string): string => {
    const id = ids.get(key) ?? newId();
    ids.set(key, id);
    return id;
  };
  const variantOf = (unit: string): string => idOf(`variant ${unit}`);
  const unitOf = (order: string, { units }: CaseOrder, unit: string) => {
    const pack = units[unit]?.pack;
    return pack === undefined
      ? { itemId: idOf(`${order} line ${unit}`), componentId: null }
      : { itemId: idOf(`${order} line ${pack}`), componentId: idOf(`${order} packed ${unit}`) };
  };
  const insert = async (table: string, row: Readonly<Record<string, unknown>>): Promise<void> => {
    const values = Object.entries({ businessId: business.businessId, storeId, ...row });
    const columns = values.map(([column]) => `"${column}"`).join(', ');
    const places = values.map((_value, index) => `$${String(index + 1)}`).join(', ');
    await sql(
      `INSERT INTO ${table} (${columns}) VALUES (${places})`,
      values.map(([, value]) => value),
    );
  };

  const addLines = async (key: string, codOrderId: string, order: CaseOrder): Promise<void> => {
    const lines = new Map<string, { quantity: number; total: number; variantId: string }>();
    for (const [unit, { quantity, total, pack }] of Object.entries(order.units)) {
      const { itemId } = unitOf(key, order, unit);
      const packed = lines.get(itemId)?.total ?? 0;
      const sold = { quantity: pack === undefined ? quantity : 1, variantId: variantOf(pack ?? unit) };
      lines.set(itemId, { ...sold, total: packed + total });
    }
    for (const [id, { quantity, total, variantId }] of lines) {
      await insert('cod_order_item', {
        ...{ id, codOrderId, variantId, productId: 3, quantity, kind: 'cart', offerIds: [] },
        ...{ unitPrice: Math.floor(total / quantity), totalPrice: total },
      });
    }
    for (const [unit, { quantity, total, pack }] of Object.entries(order.units)) {
      if (pack === undefined) continue;
      const { itemId, componentId } = unitOf(key, order, unit);
      const packed = { id: componentId, itemId, productId: 4, variantId: variantOf(unit), quantity };
      await insert('cod_order_item_component', { ...packed, listPrice: total, shareTotal: total });
    }
  };

  const place = async (key: string, order: CaseOrder): Promise<void> => {
    const seed = { total: totalOf(order), at: caseDay(order.placedOn).toISOString() };
    const id = await placed(business, seed);
    ids.set(key, id);
    await sql('DELETE FROM cod_order_item WHERE "codOrderId" = $1', [id]);
    const exchanged = order.exchangeOf === undefined ? null : idOf(order.exchangeOf);
    await sql(
      'UPDATE cod_order SET "discountTotal" = $2, "exchangeOfOrderId" = $3, "exchangeCredit" = $4 WHERE id = $1',
      [id, order.discount ?? 0, exchanged, order.credit ?? null],
    );
    await addLines(key, id, order);
  };

  const bring = async (key: string, order: CaseOrder): Promise<void> => {
    if (!ids.has(key)) await place(key, order);
    const change = `UPDATE cod_order SET "acceptanceId" = $3, "acceptanceVersion" = $3, "acceptedTotal" = $2, ${ENDS[order.end]} WHERE id = $1`;
    const { acceptedTotal = null } = order;
    await sql(change, [idOf(key), acceptedTotal, acceptedTotal === null ? null : newId()]);
    for (const [unit, quantity] of Object.entries(order.accepted ?? {})) {
      const { itemId } = unitOf(key, order, unit);
      await sql('UPDATE cod_order_item SET "acceptedQuantity" = $2 WHERE id = $1', [itemId, quantity]);
    }
  };

  const keepStock = async (
    { returnId, variantId, ...went }: Omit<ReturnLine, 'productId'> & { readonly returnId: string },
    unit: string,
    came: CaseReturn,
  ): Promise<void> => {
    if (came.found === undefined) return;
    const [codOrderId, found] = [idOf(came.of), amountOf(came.found, unit)];
    await sql(
      `INSERT INTO product_variant (id, sku, "trackInventory") VALUES ($1, 'SEEDED', 'FALSE') ON CONFLICT DO NOTHING`,
      [variantId],
    );
    await sql(
      `INSERT INTO goods_out ("businessId", "storeId", id, "codOrderId", "variantId", "isCounted")
         VALUES ($1, $2, $3, $4, $5, false) ON CONFLICT DO NOTHING`,
      [business.businessId, storeId, newId(), codOrderId, variantId],
    );
    await insert('goods_back', {
      ...{ id: newId(), returnId, codOrderId, variantId, missingSince: HERE },
      ...{ restockedQty: went.restockQty + found, damagedQty: went.damagedQty, missingQty: went.missingQty - found },
      reversedAt: came.state === 'reversed' ? HERE : null,
    });
  };

  const record = async (key: string, came: CaseReturn, order: CaseOrder): Promise<void> => {
    const id = idOf(key);
    const isProcessed = came.state === 'processed' || came.state === 'reversed';
    await insert('return_record', {
      ...{ id, codOrderId: idOf(came.of), kind: came.kind, state: came.state, createdAt: HERE },
      exchangeOrderId: came.exchange === undefined ? null : idOf(came.exchange),
      openedAt: came.state === 'planned' || came.state === 'void' ? null : HERE,
      processedAt: isProcessed ? caseDay(came.processedOn ?? 12) : null,
      processedById: isProcessed ? 1 : null,
    });
    for (const [unit, quantity] of Object.entries(came.units)) {
      const goods = { returnId: id, productId: 3, variantId: variantOf(unit) };
      const [damagedQty, missingQty] = [amountOf(came.damaged, unit), amountOf(came.missing, unit)];
      await insert('return_record_item', {
        ...{ ...goods, id: newId(), ...unitOf(came.of, order, unit), quantity },
        refusedQuantity: amountOf(came.refused, unit),
      });
      if (!isProcessed) continue;
      const restockQty = quantity - damagedQty - missingQty;
      const line = { ...goods, restockQty, damagedQty, missingQty };
      await insert('return_record_line', { ...line, id: newId() });
      await keepStock(line, unit, came);
    }
  };

  const stage = async ({ orders, returns }: RefundStep): Promise<void> => {
    for (const [key, order] of Object.entries(orders)) await bring(key, order);
    await sql('DELETE FROM return_record WHERE id = ANY($1::bigint[])', [Object.keys(returns).map(idOf)]);
    for (const [key, came] of Object.entries(returns)) {
      const order = orders[came.of];
      if (order === undefined) throw new Error(`the case has no order ${came.of}`);
      await record(key, came, order);
    }
  };
  const keyOf = (id: string): string => [...ids].find(([, value]) => value === id)?.[0] ?? id;

  return { stage, idOf, keyOf };
}
