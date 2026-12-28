import { STOCK_WARNINGS } from '@cod/shared';
import type { PreConfirmDto, PreConfirmWarningDto } from '../dto';

interface WarningTextIds {
  readonly what: string;
  readonly ifConfirmed?: string;
}

const TEXT_IDS: Readonly<Record<string, WarningTextIds>> = {
  [STOCK_WARNINGS.SHORT]: { what: 'order-ops.warn-stock-short', ifConfirmed: 'order-ops.warn-stock-short-then' },
  [STOCK_WARNINGS.SHORT_BUT_SELLS_ON]: {
    what: 'order-ops.warn-stock-short',
    ifConfirmed: 'order-ops.warn-stock-sells-on-then',
  },
  [STOCK_WARNINGS.NOT_CHECKED]: { what: 'order-ops.warn-stock-not-checked' },
};

export interface WarningText {
  readonly what: string;
  readonly ifConfirmed: string | null;
}

export function warningTextOf({ message }: PreConfirmWarningDto, text: (id: string) => string): WarningText {
  const ids = Object.hasOwn(TEXT_IDS, message) ? TEXT_IDS[message] : undefined;
  if (ids === undefined) return { what: message, ifConfirmed: null };
  return { what: text(ids.what), ifConfirmed: ids.ifConfirmed === undefined ? null : text(ids.ifConfirmed) };
}

export const warningsToAskAbout = ({ warnings, blocked }: PreConfirmDto): readonly PreConfirmWarningDto[] =>
  blocked === undefined && warnings.some(({ message }) => message !== STOCK_WARNINGS.NOT_CHECKED) ? warnings : [];
