import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The merchant list, its counts and its export read only intake's `cod_order` read model (ADR 0009 §9, D4200), never
 * Vendure's `Order` list: a scan of 5 M orders through Vendure breaks the 300 ms budget and skips tenant scoping.
 * An export file joins this list when it lands (P4.S2 Task 8).
 */
const PLUGINS = resolve(__dirname, '../../..');
const LIST_FILES = [
  'order-ops/api/order-list.ts',
  'order-ops/api/order-list.controller.ts',
  'order-ops/api/order-list.resolver.ts',
  'order-ops/application/order-list.service.ts',
  'order-ops/infrastructure/order-list.adapter.ts',
  'order-intake/application/cod-order-query.service.ts',
  'order-intake/infrastructure/cod-order-list.repository.ts',
  'order-intake/infrastructure/cod-order-list.filters.ts',
  'order-intake/infrastructure/cod-order-counts.reader.ts',
];

/** Vendure's order service, or its `Order` entity imported from `@vendure/core`. */
const VENDURE_ORDER_READS = [
  /\bOrderService\b/,
  /import\s*(type\s*)?\{[^}]*\bOrder\b[^}]*\}\s*from\s*'@vendure\/core'/,
];

describe('the orders list paths', () => {
  it.each(LIST_FILES)("%s never reads Vendure's orders", (file) => {
    // Arrange
    const source = readFileSync(resolve(PLUGINS, file), 'utf8');

    // Act
    const reads = VENDURE_ORDER_READS.filter((pattern) => pattern.test(source));

    // Assert
    expect(reads).toEqual([]);
  });
});
