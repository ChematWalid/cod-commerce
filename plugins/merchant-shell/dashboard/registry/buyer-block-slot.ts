import { type ComponentType, createElement, type ReactNode } from 'react';

/** What the block dialog a plugin registers is given: the customer to block, and what to do once it closes. */
export interface BuyerBlockDialogProps {
  readonly customerId: string;
  readonly onClose: () => void;
}

let dialog: ComponentType<BuyerBlockDialogProps> | undefined;

/**
 * Registers the block dialog (customers, issue 525), so the order page opens it without importing customers: a dashboard
 * imports no other plugin but this shell (D83). Called once at module load of the owning dashboard.
 * @throws when a dialog is registered already: two registrations would silently replace each other.
 */
export function registerBuyerBlockDialog(component: ComponentType<BuyerBlockDialogProps>): void {
  if (dialog !== undefined) throw new Error('A buyer block dialog is already registered.');
  dialog = component;
}

/** The registered block dialog, open while mounted; nothing before one registers. */
export function BuyerBlockDialogSlot(props: BuyerBlockDialogProps): ReactNode {
  return dialog === undefined ? null : createElement(dialog, props);
}
