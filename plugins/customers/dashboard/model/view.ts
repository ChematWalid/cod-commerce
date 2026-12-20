import { isWilayaCode, type OrderStatus, type SpamBlockReason, WILAYAS } from '@cod/shared';

const isArabic = (locale: string): boolean => locale.split(/[-_]/)[0] === 'ar';

/** A wilaya of the filter: its code and its name in the shown language (Arabic, else French). */
export interface WilayaOption {
  readonly code: string;
  readonly name: string;
}

/**
 * Every wilaya with its name in the shown language. shortcut: spam's dashboard keeps the same few lines; hoist both
 * into `@cod/shared` with the next plugin that needs it.
 */
export const wilayaOptionsOf = (locale: string): readonly WilayaOption[] =>
  WILAYAS.map(({ code, names }) => ({ code, name: names === null ? code : isArabic(locale) ? names.ar : names.fr }));

/** The name of the wilaya `code`, or the code itself when it is unknown. */
export function wilayaNameOf(code: string | null, locale: string): string | null {
  if (code === null) return null;
  if (!isWilayaCode(code)) return code;
  return wilayaOptionsOf(locale).find((option) => option.code === code)?.name ?? code;
}

/** A date as the shown language writes it; the time is left out, a day is what a merchant scans. */
export function dayOf(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));
}

/** The name a row shows: the buyer's, or null on a row only a ban made (the row then shows its phone alone). */
export const nameOf = (name: string | null): string | null => (name === null || name.trim() === '' ? null : name);

export const STATUS_LABEL_IDS: Readonly<Record<OrderStatus, string>> = {
  pending: 'customers.status-pending',
  confirmed: 'customers.status-confirmed',
  scheduled: 'customers.status-scheduled',
  canceled: 'customers.status-canceled',
  abandoned: 'customers.status-abandoned',
  dispatched: 'customers.status-dispatched',
  delivered: 'customers.status-delivered',
  returned: 'customers.status-returned',
};

export const REASON_LABEL_IDS: Readonly<Record<SpamBlockReason, string>> = {
  refused_delivery: 'customers.reason-refused-delivery',
  fake_orders: 'customers.reason-fake-orders',
  abusive: 'customers.reason-abusive',
  other: 'customers.reason-other',
};

/** `wa.me` takes the digits of the international number; the API sends a number only to a viewer who may see it. */
export const whatsappUrlOf = (phoneE164: string): string => `https://wa.me/${phoneE164.replace(/\D/gu, '')}`;
export const telUrlOf = (phoneE164: string): string => `tel:${phoneE164}`;
