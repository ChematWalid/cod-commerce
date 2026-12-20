/** A row of one store's order: the check that stands in for `storeId NOT NULL` (TenantEntity keeps it nullable). */
export const STORE_REQUIRED_CHECK = '"storeId" IS NOT NULL';

/** A business-wide settings row (reasons, statuses, settings are per business, not per store). */
export const BUSINESS_WIDE_CHECK = '"storeId" IS NULL';
