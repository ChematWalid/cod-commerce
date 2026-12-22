import { type ComponentType, createElement, type ReactNode } from 'react';
import type { StoreScope } from '../model/types';

/** What the Carriers tab a plugin registers is given: the active store and the caller's keys on it. */
export interface CarriersTabProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
}

let tab: ComponentType<CarriersTabProps> | undefined;

/**
 * Registers the Carriers tab (carriers), so the delivery page hosts it without importing carriers: a dashboard imports
 * no other plugin but this shell (D83). Called once at module load of the owning dashboard.
 * @throws when a tab is registered already: two registrations would silently replace each other.
 */
export function registerCarriersTab(component: ComponentType<CarriersTabProps>): void {
  if (tab !== undefined) throw new Error('A carriers tab is already registered.');
  tab = component;
}

/** The registered Carriers tab; nothing before one registers. */
export function CarriersTabSlot(props: CarriersTabProps): ReactNode {
  return tab === undefined ? null : createElement(tab, props);
}
