import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { AllowedPhoneEntity } from '../../infrastructure/allowed-phone.entity';
import { SpamBlockEntity } from '../../infrastructure/spam-block.entity';
import { SPAM_ENTITIES } from '../../infrastructure/spam-entities';
import { SpamRuleEntity } from '../../infrastructure/spam-rule.entity';
import { SpamSettingsEntity } from '../../infrastructure/spam-settings.entity';
import { TrustedDeviceEntity } from '../../infrastructure/trusted-device.entity';
import { SpamPlugin } from '../../spam.plugin';

type EntityClass = abstract new (...args: never[]) => object;

const checksOf = (entity: EntityClass): (string | undefined)[] =>
  getMetadataArgsStorage()
    .checks.filter((check) => check.target === entity)
    .map((check) => check.expression);

const uniqueIndexesOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .indices.filter((index) => index.target === entity && index.unique === true)
    .map((index) => index.columns);

describe('spam entities', () => {
  it('registers every spam table with the plugin', () => {
    // Act
    const registered = Reflect.getMetadata('entities', SpamPlugin) as unknown;

    // Assert
    expect(registered).toEqual(SPAM_ENTITIES);
  });

  it('requires a store on settings and rules and none on blocks, trusted devices and allowed numbers (D4506)', () => {
    // Act
    const checks = SPAM_ENTITIES.map((entity) => checksOf(entity));

    // Assert
    expect(checks).toEqual([
      ['"storeId" IS NOT NULL'],
      ['"storeId" IS NULL'],
      ['"storeId" IS NULL'],
      ['"storeId" IS NULL'],
      ['"storeId" IS NOT NULL'],
    ]);
  });

  it('keeps one row per store, per blocked value, per trusted device and per allowed number in a business', () => {
    // Act
    const unique = [SpamSettingsEntity, SpamBlockEntity, TrustedDeviceEntity, AllowedPhoneEntity].map(uniqueIndexesOf);

    // Assert
    expect(unique).toEqual([
      [['businessId', 'storeId']],
      [['businessId', 'kind', 'value']],
      [['businessId', 'deviceKey']],
      [['businessId', 'phoneE164']],
    ]);
  });

  it('orders a store\'s rules by an index on position that is not unique, as reorders renumber it (D4610 f)', () => {
    // Act
    const indexes = getMetadataArgsStorage()
      .indices.filter((index) => index.target === SpamRuleEntity)
      .map((index) => [index.columns, index.unique ?? false]);

    // Assert
    expect(indexes).toEqual([[['businessId', 'storeId', 'position'], false]]);
  });
});
