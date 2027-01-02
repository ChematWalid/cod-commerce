import { type ComponentType, createElement, type ReactNode } from 'react';
import type { StoreScope } from '../model/types';

export interface MoneyMapProps {
  readonly scope: StoreScope | null;
}

let moneyMap: ComponentType<MoneyMapProps> | undefined;

/** Registers "Your money right now" (finance), so that the profit report shows it without importing finance (D83). */
export function registerMoneyMap(component: ComponentType<MoneyMapProps>): void {
  if (moneyMap !== undefined) throw new Error('A money map is already registered.');
  moneyMap = component;
}

/** The registered money map, which asks its own permissions; nothing before one registers. */
export function MoneyMapSlot(props: MoneyMapProps): ReactNode {
  return moneyMap === undefined ? null : createElement(moneyMap, props);
}
