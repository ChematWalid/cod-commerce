import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { SpamPlugin } from '@cod/plugin-spam';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { describe, expect, it } from 'vitest';
import { loadEnv, SERVER_ROLES } from '../../src/config/env';
import { buildPlugins } from '../../src/config/plugins.config';
import { CORE_ENV } from '../support/deployed-env.fixture';

/** The P4 plugins' places in `buildPlugins`, next to `p3-plugins-order.test.ts`. */
describe('buildPlugins order of the P4 plugins', () => {
  // On every role: `migrate` creates the spam tables; spam registers in intake's gate registry (D4501).
  it.each(SERVER_ROLES)('registers SpamPlugin after OrderIntakePlugin and tenancy for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);
    const spam = plugins.indexOf(SpamPlugin);

    // Assert
    expect(spam).toBeGreaterThan(plugins.indexOf(OrderIntakePlugin));
    expect(spam).toBeGreaterThan(plugins.indexOf(TenancyPlugin));
    expect(plugins.indexOf(OrderIntakePlugin)).toBeGreaterThan(-1);
  });
});
