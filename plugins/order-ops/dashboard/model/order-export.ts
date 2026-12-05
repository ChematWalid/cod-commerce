import type {
  ExportJobStatus,
  ImportFormat,
  OrderExportBody,
  OrderExportTemplateId,
  OrderListQuery,
} from '@cod/shared';

/** What the export dialog asks: how much, in which layout, in which file. */
export interface ExportChoice {
  readonly scope: OrderExportBody['scope'];
  readonly template: OrderExportTemplateId;
  readonly format: ImportFormat;
}

/** The dialog opens on the whole filtered list as a spreadsheet of everything: the broadest, most useful default. */
export const DEFAULT_EXPORT_CHOICE: ExportChoice = { scope: 'all', template: 'everything', format: 'xlsx' };

/** How often the dialog asks a queued export how it is doing (D4209). */
export const EXPORT_POLL_MS = 2000;
/** The dialog stops asking after this long and says so (M3: the server fails a stalled job itself later). */
export const EXPORT_POLL_GIVE_UP_MS = 600_000;

/** `POST /orders/export` for the store the page is on and the list the page shows. */
export function exportBodyOf(storeId: string, query: OrderListQuery, choice: ExportChoice): object {
  return { storeId, ...choice, query };
}

/** Whether an export is still being written, so the dialog keeps asking. */
export const isExportPending = (status: ExportJobStatus): boolean => status === 'queued' || status === 'running';
