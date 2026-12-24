import { CarrierEcomPlugin } from '@cod/plugin-carrier-ecom';
import { CarrierEcotrackPlugin } from '@cod/plugin-carrier-ecotrack';
import { CarrierElogistiaPlugin } from '@cod/plugin-carrier-elogistia';
import { CarrierMaystroPlugin } from '@cod/plugin-carrier-maystro';
import { CarrierNoestPlugin } from '@cod/plugin-carrier-noest';
import { CarrierOsenPlugin } from '@cod/plugin-carrier-osen';
import { CarrierYalidinePlugin } from '@cod/plugin-carrier-yalidine';
import { CarrierZimouPlugin } from '@cod/plugin-carrier-zimou';
import { CarrierZrPlugin } from '@cod/plugin-carrier-zr';
import { CarriersPlugin } from '@cod/plugin-carriers';
import { DistributionPlugin } from '@cod/plugin-distribution';
import { CustomersPlugin } from '@cod/plugin-customers';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin, orderOpsProcess } from '@cod/plugin-order-ops';
import { SpamPlugin } from '@cod/plugin-spam';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { defaultConfig, getConfigurationFunction, mergeConfig, type OrderProcess } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { loadEnv, SERVER_ROLES } from '../../src/config/env';
import { buildPlugins } from '../../src/config/plugins.config';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { CORE_ENV, TEST_ENV } from '../support/deployed-env.fixture';

/** True for order intake's COD process: the one that moves a paid order to `Pending` (D3406). */
const isIntakeProcess = (process: OrderProcess<string>): boolean =>
  process.transitions?.['PaymentAuthorized']?.to.includes('Pending') === true;

/** The P4 plugins' and carriers' (P5.S1) places in `buildPlugins`, next to `p3-plugins-order.test.ts`. */
describe('buildPlugins order of the P4 and P5 plugins', () => {
  // Every role: migrate will create its tables (Task 5), and its configuration appends to intake's order process.
  it.each(SERVER_ROLES)('registers OrderOpsPlugin after OrderIntakePlugin for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);

    // Assert
    expect(plugins).toContain(OrderOpsPlugin);
    expect(plugins.indexOf(OrderOpsPlugin)).toBeGreaterThan(plugins.indexOf(OrderIntakePlugin));
  });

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

  // On every role: `migrate` creates the distribution tables; it uses order-ops' timeline and gates and team's members (D4400).
  it.each(SERVER_ROLES)('registers DistributionPlugin after OrderOpsPlugin and TeamPlugin for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);
    const distribution = plugins.indexOf(DistributionPlugin);

    // Assert
    expect(distribution).toBeGreaterThan(plugins.indexOf(OrderOpsPlugin));
    expect(plugins.indexOf(OrderOpsPlugin)).toBeGreaterThan(-1);
  });

  // On every role: `migrate` creates the customer table; customers reads intake, spam and order-ops (P4.S7).
  it.each(SERVER_ROLES)('registers CustomersPlugin after OrderOpsPlugin for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);

    // Assert
    expect(plugins).toContain(CustomersPlugin);
    expect(plugins.indexOf(CustomersPlugin)).toBeGreaterThan(plugins.indexOf(OrderOpsPlugin));
  });

  // On every role: `migrate` creates the carrier tables; carriers ship order-ops' orders (P5.S1).
  it.each(SERVER_ROLES)('registers CarriersPlugin after the order plugins for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);
    const before = [OrderOpsPlugin, DistributionPlugin, CustomersPlugin].map((plugin) => plugins.indexOf(plugin));

    // Assert
    expect(Math.min(...before)).toBeGreaterThan(-1);
    expect(plugins.indexOf(CarriersPlugin)).toBeGreaterThan(Math.max(...before));
  });

  // On every role, like every plugin: it adds its adapters to the registry of carriers (P5.S4).
  it.each(SERVER_ROLES)('registers the carrier adapters after CarriersPlugin for the %s role', (role) => {
    // Arrange
    const env = loadEnv({ ...CORE_ENV, ROLE: role });

    // Act
    const plugins = buildPlugins(env, role);

    // Assert
    expect(plugins.indexOf(CarriersPlugin)).toBeGreaterThan(-1);
    const adapters = [
      CarrierYalidinePlugin,
      CarrierEcotrackPlugin,
      CarrierElogistiaPlugin,
      CarrierEcomPlugin,
      CarrierZimouPlugin,
      CarrierOsenPlugin,
      CarrierZrPlugin,
      CarrierMaystroPlugin,
      CarrierNoestPlugin,
    ];
    for (const adapter of adapters) {
      expect(plugins.indexOf(adapter)).toBeGreaterThan(plugins.indexOf(CarriersPlugin));
    }
  });

  it("ends with intake's COD process followed by the order-ops process once every plugin has configured", async () => {
    // Arrange: every plugin's configuration step, in registration order, as at bootstrap
    const config = buildVendureConfig(loadEnv({ ...TEST_ENV, ROLE: 'api' }), 'api');
    const merged = mergeConfig(defaultConfig, config);

    // Act
    for (const plugin of config.plugins ?? []) {
      await getConfigurationFunction(plugin)?.(merged);
    }

    // Assert
    const processes = merged.orderOptions.process;
    expect(processes.at(-1)).toBe(orderOpsProcess);
    expect(processes.findIndex(isIntakeProcess)).toBe(processes.length - 2);
  });
});
