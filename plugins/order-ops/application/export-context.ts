import type { BusinessId } from '@cod/shared';

/** Who an order export reads and writes as: a request, and its business as the tenant guard named it. */
export interface ExportContext<R> {
  readonly request: R;
  readonly businessId: BusinessId;
}
