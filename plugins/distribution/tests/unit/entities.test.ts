import { TenantEntity } from '@cod/plugin-tenancy';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { DistributionPlugin } from '../../distribution.plugin';
import { AssignmentRuleEntity } from '../../infrastructure/assignment-rule.entity';
import { AssignmentSettingsEntity } from '../../infrastructure/assignment-settings.entity';
import { DISTRIBUTION_ENTITIES } from '../../infrastructure/distribution-entities';

type EntityClass = abstract new (...args: never[]) => object;

const tableOf = (entity: EntityClass): string | undefined =>
  getMetadataArgsStorage().tables.find((table) => table.target === entity)?.name;

const checksOf = (entity: EntityClass): (string | undefined)[] =>
  getMetadataArgsStorage()
    .checks.filter((check) => check.target === entity)
    .map((check) => check.expression);

const indexesOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .indices.filter((index) => index.target === entity)
    .map((index) => [index.name, index.columns, index.unique ?? false]);

describe('distribution entities', () => {
  it('registers the settings and rules tables with the plugin', () => {
    // Act
    const registered = Reflect.getMetadata('entities', DistributionPlugin) as unknown;

    // Assert
    expect(registered).toEqual(DISTRIBUTION_ENTITIES);
    expect(DISTRIBUTION_ENTITIES.map(tableOf)).toEqual(['assignment_settings', 'assignment_rule']);
  });

  it('keeps both tables business-wide tenant tables, owned by no store (D4405, D4406)', () => {
    // Act
    const checks = DISTRIBUTION_ENTITIES.map(checksOf);

    // Assert
    expect(checks).toEqual([['"storeId" IS NULL'], ['"storeId" IS NULL']]);
    for (const entity of DISTRIBUTION_ENTITIES) expect(entity.prototype).toBeInstanceOf(TenantEntity);
  });

  it('keeps one settings row per business under its own index name', () => {
    // Act
    const indexes = indexesOf(AssignmentSettingsEntity);

    // Assert
    expect(indexes).toEqual([['assignment_settings_business', ['businessId'], true]]);
  });

  it("orders a business's rules by an index on position that is not unique, as reorders renumber it", () => {
    // Act
    const indexes = indexesOf(AssignmentRuleEntity);

    // Assert
    expect(indexes).toEqual([['assignment_rule_position', ['businessId', 'position'], false]]);
  });
});
