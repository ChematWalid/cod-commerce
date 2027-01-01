import type { ParcelCheck } from '@cod/shared';
import { type ComponentType, createElement, type ReactNode } from 'react';
import type { StoreScope } from '../model/types';

/** What the "Select delivery agent" dialog is given: the orders to dispatch, through the store of `scope`. */
export interface DispatchDialogProps {
  readonly scope: StoreScope | null;
  readonly orderIds: readonly string[];
  /** The number the host shows of each order, to name one the dialog cannot read. */
  readonly numbers: Readonly<Record<string, string | null>>;
  /** Called once it closes, with the orders that are not dispatched. */
  readonly onClose: (notDispatched: readonly string[]) => void;
}

/** What one order's shipment card is given. */
export interface ShipmentCardProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  /** The account chosen for the order; it may no longer exist. */
  readonly carrierAccountId: string | null;
  /** Whether the server still lets the order be dispatched, and so be given another carrier. */
  readonly canChoose: boolean;
  readonly cancelled: boolean;
  /** Called after the order's carrier changed. */
  readonly onChanged: () => void;
}

/** What the order page's parcel notice is given. */
export interface OrderParcelNoticeProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  /** Opens the host's dispatch dialog; null when the order cannot be dispatched. */
  readonly onDispatch: (() => void) | null;
  /** Called after an answer changed the order. */
  readonly onChanged: () => void;
}

/** What the host's cancel form is given: the parcels said never sent, words to show, and whom to tell once cancelled. */
export interface CancelAnswers {
  readonly neverSentParcelIds: readonly string[];
  readonly notice: ReactNode;
  readonly onCancelled: () => void;
}

const NOTHING_ASKED: CancelAnswers = { neverSentParcelIds: [], notice: null, onCancelled: () => undefined };

/** What the question before a cancel is given; `awaitsAnswer` is read when it opens, null when the host has not read it. */
export interface CancelParcelQuestionProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly awaitsAnswer: boolean | null;
  readonly children: (answers: CancelAnswers) => ReactNode;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}

/** What a member must check on a parcel, or null for nothing to say. */
export interface ParcelCheckNoticeProps {
  readonly check: ParcelCheck | null;
}

/** The dispatch screens of the plugin that owns carriers. */
export interface DispatchScreens {
  readonly Dialog: ComponentType<DispatchDialogProps>;
  readonly ShipmentCard: ComponentType<ShipmentCardProps>;
  readonly OrderParcelNotice: ComponentType<OrderParcelNoticeProps>;
  readonly CancelParcelQuestion: ComponentType<CancelParcelQuestionProps>;
  readonly ParcelCheckNotice: ComponentType<ParcelCheckNoticeProps>;
}

let screens: DispatchScreens | undefined;

/**
 * Registers the dispatch screens (carriers), so the order pages host them without importing carriers: a dashboard
 * imports no other plugin but this shell (D83). Called once at module load of the owning dashboard. The host shows them
 * only to holders of `orders.dispatch`; the order's notice also to who may answer for a parcel in doubt.
 * @throws when they are registered already: two registrations would silently replace each other.
 */
export function registerDispatch(registered: DispatchScreens): void {
  if (screens !== undefined) throw new Error('Dispatch screens are already registered.');
  screens = registered;
}

/** The registered dispatch dialog, open while mounted; nothing before one registers. */
export function DispatchDialogSlot(props: DispatchDialogProps): ReactNode {
  return screens === undefined ? null : createElement(screens.Dialog, props);
}

/** The registered shipment card; nothing before one registers. */
export function ShipmentCardSlot(props: ShipmentCardProps): ReactNode {
  return screens === undefined ? null : createElement(screens.ShipmentCard, props);
}

/** The registered notice of an order's parcel; nothing before one registers. */
export function OrderParcelNoticeSlot(props: OrderParcelNoticeProps): ReactNode {
  return screens === undefined ? null : createElement(screens.OrderParcelNotice, props);
}

/** The registered question before a cancel; the host's cancel form alone before one registers. */
export function CancelParcelQuestionSlot(props: CancelParcelQuestionProps): ReactNode {
  return screens === undefined ? props.children(NOTHING_ASKED) : createElement(screens.CancelParcelQuestion, props);
}

/** The registered notice of a parcel already read; nothing before one registers. */
export function ParcelCheckNoticeSlot(props: ParcelCheckNoticeProps): ReactNode {
  return screens === undefined ? null : createElement(screens.ParcelCheckNotice, props);
}
