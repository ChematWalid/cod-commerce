import type { OrderEditPreview } from './edit';

/** `POST /orders/:id/merge` (D4811): the kept and the cancelled order, and the kept order's re-price. */
export interface MergeDuplicatesResult {
  keptId: string;
  keptNumber: string;
  mergedId: string;
  mergedNumber: string;
  preview: OrderEditPreview;
}
