/** The P3 statuses a `cod_order` row can hold: the Vendure states the minimal order process reaches (D3406). */
export const COD_ORDER_STATUSES = ['Pending', 'Confirmed', 'Scheduled', 'Cancelled', 'Returned'] as const;

/** Days an `intake_hold` row is kept for the spam review before it expires (D3411). */
export const INTAKE_HOLD_RETENTION_DAYS = 30;
