import { type CustomFieldDefinition, type CustomFieldValues, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { CustomFieldsService } from '../../application/custom-fields/custom-fields.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type {
  CustomFieldRow,
  CustomFieldStore,
  NewCustomField,
  OrderCustomValuesPort,
} from '../../domain/ports/custom-field-store.port';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const ORDER = '1001';
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

/** The fields and the order values in memory, per business. */
class InMemoryCustomFields implements CustomFieldStore, OrderCustomValuesPort {
  readonly rows = new Map<string, CustomFieldRow[]>();
  readonly stored = new Map<string, CustomFieldValues>();
  readonly steps: string[] = [];
  private lastId = 100;

  list(scope: TenantScope): Promise<readonly CustomFieldRow[]> {
    return Promise.resolve([...(this.rows.get(scope.businessId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder));
  }

  insert(scope: TenantScope, field: NewCustomField): Promise<void> {
    this.lastId += 1;
    this.rows.set(scope.businessId, [
      ...(this.rows.get(scope.businessId) ?? []),
      { ...field, id: String(this.lastId) },
    ]);
    return Promise.resolve();
  }

  update(scope: TenantScope, id: string, field: Omit<NewCustomField, 'key'>): Promise<void> {
    const rows = (this.rows.get(scope.businessId) ?? []).map((row) => (row.id === id ? { ...row, ...field } : row));
    this.rows.set(scope.businessId, rows);
    return Promise.resolve();
  }

  lock(_scope: TenantScope, order: ActionOrder): Promise<void> {
    this.steps.push(`lock ${order.id}`);
    return Promise.resolve();
  }

  read(scope: TenantScope, order: ActionOrder): Promise<CustomFieldValues> {
    this.steps.push(`read ${order.id}`);
    return Promise.resolve(this.stored.get(`${scope.businessId}:${order.id}`) ?? {});
  }

  write(scope: TenantScope, order: ActionOrder, values: CustomFieldValues): Promise<void> {
    this.stored.set(`${scope.businessId}:${order.id}`, values);
    return Promise.resolve();
  }
}

const definition = (key: string, over: Partial<CustomFieldDefinition> = {}): CustomFieldDefinition => ({
  key,
  label: { ar: key, en: key },
  kind: 'text',
  required: false,
  active: true,
  ...over,
});

const codeOf = async (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => 'resolved',
    (error: unknown) => (error as { code?: string }).code,
  );

describe('CustomFieldsService', () => {
  let orders: InMemoryOrders;
  let memory: InMemoryCustomFields;
  let service: CustomFieldsService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    memory = new InMemoryCustomFields();
    service = new CustomFieldsService({ orders, fields: memory, values: memory, activity: orders });
    orders.add(A, aPendingOrder(ORDER));
  });

  it('adds new keys, replaces the settings of a known key and leaves a key not named as it was', async () => {
    // Arrange
    await service.save(A, [definition('gift'), definition('note')]);

    // Act
    const saved = await service.save(A, [definition('gift', { required: true, active: false })]);

    // Assert
    expect(saved.map(({ key, required, active }) => ({ key, required, active }))).toEqual([
      { key: 'gift', required: true, active: false },
      { key: 'note', required: false, active: true },
    ]);
  });

  it('refuses a business holding more fields than the cap', async () => {
    // Arrange
    const many = Array.from({ length: 31 }, (_, index) => definition(`f${String(index)}`));

    // Act
    const code = await codeOf(service.save(A, many));

    // Assert
    expect(code).toBe(C.INVALID_INPUT);
    expect(await service.list(A)).toEqual([]);
  });

  it('saves values, answers what required fields are still empty and records one activity row', async () => {
    // Arrange
    await service.save(A, [definition('gift', { required: true }), definition('note', { required: true })]);

    // Act
    const saved = await service.setValues(caller, ORDER, { gift: 'yes' });

    // Assert
    expect(saved).toEqual({ values: { gift: 'yes' }, missingFields: ['note'] });
    expect(await service.valuesOf(caller, ORDER)).toEqual(saved);
    expect(orders.activities).toEqual([
      expect.objectContaining({ summary: 'Order custom fields changed', storeId: '1' }),
    ]);
  });

  it('keeps what another agent saved since the form was opened, reading under the lock of the order', async () => {
    // Arrange
    await service.save(A, [definition('size'), definition('colour')]);
    await service.setValues(caller, ORDER, { size: 'M' });
    memory.steps.length = 0;

    // Act
    const saved = await service.setValues(caller, ORDER, { colour: 'red' });

    // Assert
    expect(saved.values).toEqual({ size: 'M', colour: 'red' });
    expect(memory.steps).toEqual(['lock 1001', 'read 1001']);
  });

  it('keeps the value of a field made inactive and no longer requires it', async () => {
    // Arrange
    await service.save(A, [definition('gift', { required: true })]);
    await service.setValues(caller, ORDER, { gift: 'yes' });
    await service.save(A, [definition('gift', { required: true, active: false })]);

    // Act
    const saved = await service.setValues(caller, ORDER, {});

    // Assert
    expect(saved).toEqual({ values: { gift: 'yes' }, missingFields: [] });
  });

  it('reads a choice removed since as empty, so sending back what was read saves', async () => {
    // Arrange
    await service.save(A, [definition('size', { kind: 'choice', options: ['S', 'XL'], required: true })]);
    await service.setValues(caller, ORDER, { size: 'XL' });
    await service.save(A, [definition('size', { kind: 'choice', options: ['S'], required: true })]);

    // Act
    const read = await service.valuesOf(caller, ORDER);
    const resent = await service.setValues(caller, ORDER, read.values);

    // Assert
    expect(read).toEqual({ values: {}, missingFields: ['size'] });
    expect(resent.values).toEqual({});
  });

  it('refuses a value for an unknown field and writes nothing', async () => {
    // Act
    const code = await codeOf(service.setValues(caller, ORDER, { nope: 'x' }));

    // Assert
    expect(code).toBe(C.INVALID_INPUT);
    expect(memory.stored.size).toBe(0);
    expect(orders.activities).toEqual([]);
  });

  it("answers not found for another business's order and never shows its fields", async () => {
    // Arrange
    await service.save(B, [definition('secret')]);

    // Act
    const read = await codeOf(service.valuesOf({ scope: B, storeIds: ['1'] }, ORDER));
    const listed = await service.list(A);

    // Assert
    expect(read).toBe(C.ORDER_NOT_FOUND);
    expect(listed).toEqual([]);
  });
});
