import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import {
  type ConfigService,
  defaultConfig,
  getConfigurationFunction,
  mergeConfig,
  type Order,
  type OrderProcess,
  type OrderState,
  OrderStateMachine,
} from '@vendure/core';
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

  it("never lets a placed order reach Modifying, the one state Vendure's own modification works in", async () => {
    const config = mergeConfig(defaultConfig, {});
    await getConfigurationFunction(OrderIntakePlugin)?.(config);
    await getConfigurationFunction(OrderOpsPlugin)?.(config);
    const machine = new OrderStateMachine(config as ConfigService);

    const reached = new Set<OrderState>(['Pending']);
    for (const state of reached) {
      for (const next of machine.getNextStates({ state } as Order)) reached.add(next);
    }

    expect(reached).toContain('Delivered');
    expect(reached).not.toContain('Modifying');
  });
});
