import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CustomersPlugin } from '../../customers.plugin';
import { CustomerEntity } from '../../infrastructure/customer.entity';

describe('customer entity', () => {
  it('registers the customer table with the plugin', () => {
    // Act
    const registered = Reflect.getMetadata('entities', CustomersPlugin) as unknown;

    // Assert
    expect(registered).toEqual([CustomerEntity]);
  });

  it('belongs to no store: a customer is business-wide (D4700)', () => {
    // Act
    const checks = getMetadataArgsStorage()
      .checks.filter((check) => check.target === CustomerEntity)
      .map((check) => [check.name, check.expression]);

    // Assert
    expect(checks).toEqual([['CHK_cod_customer_business_wide', '"storeId" IS NULL']]);
  });

  it('keeps one row per phone in a business, under an explicit index name', () => {
    // Act
    const unique = getMetadataArgsStorage()
      .indices.filter((index) => index.target === CustomerEntity && index.unique === true)
      .map((index) => [index.name, index.columns]);

    // Assert
    expect(unique).toEqual([['IDX_cod_customer_business_phone', ['businessId', 'phoneE164']]]);
  });
});
