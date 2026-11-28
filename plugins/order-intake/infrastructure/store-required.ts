/** Every read-model row is store-owned: the check that stands in for `storeId NOT NULL` (TenantEntity keeps it nullable). */
export const STORE_REQUIRED_CHECK = '"storeId" IS NOT NULL';
