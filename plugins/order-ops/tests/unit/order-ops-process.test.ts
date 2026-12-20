import { defaultConfig, getConfigurationFunction, mergeConfig, type OrderProcess } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { orderOpsProcess } from '../../infrastructure/vendure/order-ops-process';
import { OrderOpsPlugin } from '../../order-ops.plugin';

describe('OrderOpsPlugin configuration', () => {
  it('appends its process after the processes order intake assigned', async () => {
    // Arrange: order intake assigns the whole array (D3406) and is registered before order-ops
    const config = mergeConfig(defaultConfig, {});
    const intakeProcesses: OrderProcess<string>[] = [{ transitions: {} }, { transitions: { Pending: { to: [] } } }];
    config.orderOptions.process = intakeProcesses;

    // Act
    await getConfigurationFunction(OrderOpsPlugin)?.(config);

    // Assert
    expect(config.orderOptions.process).toEqual([...intakeProcesses, orderOpsProcess]);
    expect(config.orderOptions.process.at(-1)).toBe(orderOpsProcess);
  });
});
