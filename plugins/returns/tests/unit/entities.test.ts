import { TenantEntity } from '@cod/plugin-tenancy';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { ReturnRecordItemEntity } from '../../infrastructure/return-record-item.entity';
import { ReturnRecordLineEntity } from '../../infrastructure/return-record-line.entity';
import { ReturnRecordEntity } from '../../infrastructure/return-record.entity';
import { ReturnsPlugin } from '../../returns.plugin';

type EntityClass = abstract new (...args: never[]) => object;

const checksOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .checks.filter((check) => check.target === entity)
    .map((check) => [check.name, check.expression])
    .sort();

const indexesOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .indices.filter((index) => index.target === entity)
    .map(({ name, columns, unique, where }) => ({ name, columns, unique: unique ?? false, where }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

describe('returns entities', () => {
  it('registers three store-owned tenant tables', () => {
    // Act
    const registered = Reflect.getMetadata('entities', ReturnsPlugin) as EntityClass[];

    // Assert
    expect(registered).toEqual([ReturnRecordEntity, ReturnRecordItemEntity, ReturnRecordLineEntity]);
    for (const entity of registered) {
      expect(entity.prototype).toBeInstanceOf(TenantEntity);
      expect(checksOf(entity)).toContainEqual([expect.any(String), '"storeId" IS NOT NULL']);
    }
  });

  it('allows one return in progress and one of refused units per order, one undelivered return and one return per exchange (D5301, D6609)', () => {
    expect(indexesOf(ReturnRecordEntity).filter((index) => (index as { unique: boolean }).unique)).toEqual([
      {
        name: 'return_record_live_exchange',
        columns: ['businessId', 'exchangeOrderId'],
        unique: true,
        where: `"exchangeOrderId" IS NOT NULL AND "state" <> 'reversed'`,
      },
      {
        name: 'return_record_live_undelivered',
        columns: ['businessId', 'codOrderId'],
        unique: true,
        where: `"kind" = 'undelivered' AND NOT "state" IN ('void', 'reversed')`,
      },
      {
        name: 'return_record_one_in_progress',
        columns: ['businessId', 'codOrderId'],
        unique: true,
        where: `"kind" <> 'refused' AND "state" IN ('planned', 'open')`,
      },
      {
        name: 'return_record_order_scope',
        columns: ['businessId', 'storeId', 'codOrderId', 'id'],
        unique: true,
        where: undefined,
      },
      {
        name: 'return_record_refused',
        columns: ['businessId', 'codOrderId'],
        unique: true,
        where: `"kind" = 'refused' AND "state" = 'open'`,
      },
      { name: 'return_record_scope', columns: ['businessId', 'storeId', 'id'], unique: true, where: undefined },
    ]);
  });

  it('never records more refused units than a line of a return expects (D6339)', () => {
    expect(checksOf(ReturnRecordItemEntity)).toContainEqual([
      'CHK_return_record_item_refused',
      '"refusedQuantity" BETWEEN 0 AND "quantity"',
    ]);
  });

  it('counts an order line, and a product of a pack, once per return and a variant once per result (D5320)', () => {
    expect(indexesOf(ReturnRecordItemEntity)).toEqual([
      {
        name: 'return_record_item_packed',
        columns: ['businessId', 'returnId', 'componentId'],
        unique: true,
        where: '"componentId" IS NOT NULL',
      },
      {
        name: 'return_record_item_plain',
        columns: ['businessId', 'returnId', 'itemId'],
        unique: true,
        where: '"componentId" IS NULL',
      },
      { name: 'return_record_item_return', columns: ['businessId', 'returnId'], unique: false, where: undefined },
    ]);
    expect(indexesOf(ReturnRecordLineEntity)).toEqual([
      {
        name: 'return_record_line_variant',
        columns: ['businessId', 'returnId', 'variantId'],
        unique: true,
        where: undefined,
      },
    ]);
  });
});
