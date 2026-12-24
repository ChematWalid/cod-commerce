import { isolateName, WILAYAS } from '@cod/shared';
import type { ClientHistoryDto, OrderDetailDto } from '../dto';

/** One count of the buyer's history line: its plural message id and the values it takes. */
export interface HistoryCount {
  readonly labelId: string;
  /** `count` picks the plural form; `number` is what is written, isolated so Arabic text never reorders it. */
  readonly values: { readonly count: number; readonly number: string };
}

const historyCountOf = (labelId: string, count: number): HistoryCount => ({
  labelId,
  values: { count, number: isolateName(String(count)) },
});

/** "N orders · N delivered · N returned" as three messages, each with its number set apart. */
export function historyCountsOf(history: ClientHistoryDto): readonly HistoryCount[] {
  return [
    historyCountOf('order-ops.history-orders', history.orders),
    historyCountOf('order-ops.history-delivered', history.delivered),
    historyCountOf('order-ops.history-returned', history.returned),
  ];
}

/** The wilaya's name in the display language (Arabic, else the Latin one); its code when it has no name. */
export function wilayaNameOf(code: string, language: string): string {
  const names = WILAYAS.find((wilaya) => wilaya.code === code)?.names;
  if (names === undefined || names === null) return code;
  return language.split(/[-_]/)[0] === 'ar' ? names.ar : names.fr;
}

/** The commune's name in the display language (Arabic, else the Latin one); null when geo does not know it. */
export function communeNameOf(buyer: OrderDetailDto['buyer'], language: string): string | null {
  if (buyer.communeName === null) return null;
  return language.split(/[-_]/)[0] === 'ar' ? buyer.communeName.arabicName : buyer.communeName.name;
}

/** A masked order (quota) carries no phone, so nothing that needs the phone is offered for it. */
export const isMasked = (order: OrderDetailDto): boolean => order.buyer.phone === null;

/** The contact dialog needs the phone to prefill and an edit the server allows. */
export const canEditContact = (order: OrderDetailDto): boolean =>
  order.allowedActions.includes('edit') && !isMasked(order);

/** The history is asked for only when the order has its own phone to look up. */
export const showsHistory = (order: OrderDetailDto): boolean => !isMasked(order);

/** The Ban button shows only when the server says the capability is on (P4.S7 registers it). */
export const showsBan = (order: OrderDetailDto): boolean => order.capabilities.ban;

/** The catalogue id of each ban reason spam knows; a reason the page does not know shows no reason. */
export const BAN_REASON_LABEL_IDS: Readonly<Record<string, string>> = {
  refused_delivery: 'order-ops.ban-reason-refused-delivery',
  fake_orders: 'order-ops.ban-reason-fake-orders',
  abusive: 'order-ops.ban-reason-abusive',
  other: 'order-ops.ban-reason-other',
};

/** Whether the server named the customer the Ban button blocks, and so the dialog can open (issue 525). */
export const banTargetOf = (order: OrderDetailDto): string | null =>
  showsBan(order) ? (order.standing?.customerId ?? null) : null;
