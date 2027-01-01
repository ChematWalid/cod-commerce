import { TenantEntity } from '@cod/plugin-tenancy';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { AbandonedCheckoutEntity } from '../../infrastructure/abandoned-checkout.entity';
import { CodOrderItemEntity } from '../../infrastructure/cod-order-item.entity';
import { CodOrderEntity } from '../../infrastructure/cod-order.entity';
import { CodOrderItemComponentEntity } from '../../infrastructure/cod-order-item-component.entity';
import { IntakeHoldEntity } from '../../infrastructure/intake-hold.entity';
import { ORDER_INTAKE_ENTITIES } from '../../infrastructure/order-intake-entities';
import { OrderCounterEntity } from '../../infrastructure/order-counter.entity';
import { VisitorSessionEntity } from '../../infrastructure/visitor-session.entity';

type EntityClass = abstract new (...args: never[]) => object;

interface IndexShape {
  columns: string[];
  unique: boolean;
  where: string | undefined;
}

/** The indexes TypeORM's decorators declare on `entity`, as column lists. */
function indexesOf(entity: EntityClass): IndexShape[] {
  return getMetadataArgsStorage()
    .indices.filter((index) => index.target === entity)
    .map((index) => ({
      columns: Array.isArray(index.columns) ? index.columns : [],
      unique: index.unique === true,
      where: index.where,
    }));
}

function tableOf(entity: EntityClass): string | undefined {
  return getMetadataArgsStorage().tables.find((table) => table.target === entity)?.name;
}

function checksOf(entity: EntityClass): (string | undefined)[] {
  return getMetadataArgsStorage()
    .checks.filter((check) => check.target === entity)
    .map((check) => check.expression);
}

describe('order intake entities', () => {
  it('cod order and intake hold unique indexes cover business and quote hash, a dashboard order claiming none', () => {
    // Arrange
    const claimIndex = { columns: ['businessId', 'quoteHash'], unique: true, where: undefined };

    // Act
    const orderIndexes = indexesOf(CodOrderEntity);
    const holdIndexes = indexesOf(IntakeHoldEntity);

    // Assert
    expect(orderIndexes).toContainEqual({ ...claimIndex, where: '"quoteHash" IS NOT NULL' });
    expect(holdIndexes).toContainEqual(claimIndex);
  });

  it('keeps the order number unique per business only once it is assigned', () => {
    // Act
    const indexes = indexesOf(CodOrderEntity);

    // Assert
    expect(indexes).toContainEqual({
      columns: ['businessId', 'orderNumber'],
      unique: true,
      where: '"orderNumber" IS NOT NULL',
    });
  });

  it('indexes the cod order list keyset and the buyer phone lookup by business', () => {
    // Act
    const indexes = indexesOf(CodOrderEntity).map((index) => index.columns);

    // Assert
    expect(indexes).toContainEqual(['businessId', 'storeId', 'status', 'createdAt', 'id']);
    expect(indexes).toContainEqual(['businessId', 'phoneE164']);
  });

  it('keeps one order counter row per business, store and status', () => {
    // Act
    const indexes = indexesOf(OrderCounterEntity);

    // Assert
    expect(indexes).toContainEqual({ columns: ['businessId', 'storeId', 'status'], unique: true, where: undefined });
  });

  it('keeps one abandoned checkout per business, store, device and phone, with its list keyset and purge index', () => {
    // Act
    const indexes = indexesOf(AbandonedCheckoutEntity);

    // Assert
    expect(indexes).toContainEqual({
      columns: ['businessId', 'storeId', 'deviceId', 'phoneE164'],
      unique: true,
      where: undefined,
    });
    expect(indexes.map((index) => index.columns)).toContainEqual([
      'businessId',
      'storeId',
      'status',
      'createdAt',
      'id',
    ]);
    expect(indexes.map((index) => index.columns)).toContainEqual(['businessId', 'updatedAt']);
  });

  it('registers the eight tenant tables, each store owned', () => {
    // Act
    const tables = ORDER_INTAKE_ENTITIES.map(tableOf);

    // Assert
    expect(tables).toEqual([
      'cod_order',
      'cod_order_item',
      'cod_order_item_component',
      'order_counter',
      'intake_hold',
      'abandoned_checkout',
      'visitor_session',
      'visitor_event',
    ]);
    for (const entity of ORDER_INTAKE_ENTITIES) {
      expect(entity.prototype).toBeInstanceOf(TenantEntity);
      expect(checksOf(entity)).toContain('"storeId" IS NOT NULL');
    }
  });

  it('keeps what a buyer accepted or paid within the order, null for nothing special (D6339)', () => {
    // Act
    const names = ['acceptedTotal', 'returnedCash', 'acceptedQuantity'];
    const columns = getMetadataArgsStorage()
      .columns.filter(({ target }) =>
        [CodOrderEntity, CodOrderItemEntity, CodOrderItemComponentEntity].some((entity) => entity === target),
      )
      .filter(({ propertyName }) => names.includes(propertyName));

    // Assert
    expect(columns.map(({ options }) => options.nullable)).toEqual([true, true, true, true]);
    expect(checksOf(CodOrderEntity)).toEqual(
      expect.arrayContaining([
        '"acceptedTotal" BETWEEN 0 AND "total"',
        '"returnedCash" BETWEEN 0 AND "total"',
        '("acceptanceId" IS NOT NULL)::int = num_nonnulls("acceptedTotal", "returnedCash") + "keptEverything"::int',
        '"acceptanceId" IS NULL OR "acceptanceVersion" IS NOT DISTINCT FROM "acceptanceId"',
      ]),
    );
    for (const entity of [CodOrderItemEntity, CodOrderItemComponentEntity]) {
      expect(checksOf(entity)).toContain('"acceptedQuantity" BETWEEN 0 AND "quantity"');
    }
  });

  it('keeps one visitor session per business, store and device (D3417)', () => {
    // Act
    const indexes = indexesOf(VisitorSessionEntity);

    // Assert
    expect(indexes).toContainEqual({ columns: ['businessId', 'storeId', 'deviceId'], unique: true, where: undefined });
  });

  it('adds the assignment columns nullable or with a constant default, so no row is rewritten (D4403)', () => {
    // Arrange
    const names = ['assignedAt', 'assignmentHops', 'assignmentFlagged', 'lastTouchedAt', 'lastTouchedById'];

    // Act
    const columns = getMetadataArgsStorage()
      .columns.filter((column) => column.target === CodOrderEntity && names.includes(column.propertyName))
      .map(({ propertyName, options }) => [
        propertyName,
        options.type,
        options.nullable ?? false,
        options.default as unknown,
      ]);

    // Assert
    expect(columns).toEqual([
      ['assignedAt', 'timestamptz', true, undefined],
      ['assignmentHops', 'integer', false, 0],
      ['assignmentFlagged', 'boolean', false, false],
      ['lastTouchedAt', 'timestamptz', true, undefined],
      ['lastTouchedById', 'integer', true, undefined],
    ]);
  });

  it('adds the parcel copies nullable without a default, so no row is rewritten (D5119)', () => {
    // Act
    const columns = getMetadataArgsStorage()
      .columns.filter(
        ({ target, propertyName }) =>
          target === CodOrderEntity && ['trackingNumber', 'dispatchedAt'].includes(propertyName),
      )
      .map(({ propertyName, options }) => [propertyName, options.type, options.nullable, options.default as unknown]);

    // Assert
    expect(columns).toEqual([
      ['trackingNumber', 'text', true, undefined],
      ['dispatchedAt', 'timestamptz', true, undefined],
    ]);
  });

  it('adds the exchange columns nullable without a default, so no row is rewritten (P5.S3)', () => {
    // Arrange
    const names = ['exchangeOfOrderId', 'exchangeSiblingOrderId', 'exchangeCredit'];

    // Act
    const columns = getMetadataArgsStorage()
      .columns.filter(({ target, propertyName }) => target === CodOrderEntity && names.includes(propertyName))
      .map(({ propertyName, options }) => [propertyName, options.type, options.nullable, options.default as unknown]);

    // Assert
    expect(columns).toEqual([
      ['exchangeOfOrderId', 'bigint', true, undefined],
      ['exchangeSiblingOrderId', 'bigint', true, undefined],
      ['exchangeCredit', 'integer', true, undefined],
    ]);
  });

  it('declares the open assignee index for TypeORM to leave alone: its migration builds it concurrently (D4403)', () => {
    // Act
    const index = getMetadataArgsStorage().indices.find(
      (entry) => entry.target === CodOrderEntity && entry.name === 'cod_order_open_assignee',
    );

    // Assert
    expect(index?.synchronize).toBe(false);
  });

  it('records each variant once per line of a pack, and finds the orders of a packed product or variant (D6705)', () => {
    // Act
    const indexes = indexesOf(CodOrderItemComponentEntity);

    // Assert
    expect(indexes).toEqual(
      expect.arrayContaining([
        { columns: ['businessId', 'itemId', 'variantId'], unique: true, where: undefined },
        { columns: ['businessId', 'variantId', 'itemId'], unique: false, where: undefined },
        { columns: ['businessId', 'productId', 'itemId'], unique: false, where: undefined },
      ]),
    );
  });

  it('references a component to its line with the whole scope, checked when the transaction ends', () => {
    // Act
    const storage = getMetadataArgsStorage();
    const joins = storage.joinColumns.filter((join) => join.target === CodOrderItemComponentEntity);
    const relation = storage.relations.find((entry) => entry.target === CodOrderItemComponentEntity);

    // Assert
    expect(joins.map((join) => [join.name, join.referencedColumnName])).toEqual([
      ['businessId', 'businessId'],
      ['storeId', 'storeId'],
      ['itemId', 'id'],
    ]);
    expect(relation?.options).toMatchObject({ onDelete: 'CASCADE', deferrable: 'INITIALLY DEFERRED' });
    expect(indexesOf(CodOrderItemEntity)).toContainEqual({
      columns: ['businessId', 'storeId', 'id'],
      unique: true,
      where: undefined,
    });
  });

  it('references an item to its order with the whole scope', () => {
    // Act
    const joins = getMetadataArgsStorage().joinColumns.filter((join) => join.target === CodOrderItemEntity);

    // Assert
    expect(joins.map((join) => [join.name, join.referencedColumnName])).toEqual([
      ['businessId', 'businessId'],
      ['storeId', 'storeId'],
      ['codOrderId', 'id'],
    ]);
  });
});
