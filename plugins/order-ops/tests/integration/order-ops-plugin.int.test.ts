import { PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { ConfigService } from '@vendure/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { orderOpsProcess } from '../../infrastructure/vendure/order-ops-process';
import { orderOpsTestEnvironment } from './order-ops-kit';

const BOOT_TIMEOUT_MS = 120_000;
const { server } = orderOpsTestEnvironment(963);

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

it('boots with its process last in the running order processes', () => {
  // Act
  const processes = server.app.get(ConfigService).orderOptions.process;

  // Assert
  expect(processes.at(-1)).toBe(orderOpsProcess);
});
