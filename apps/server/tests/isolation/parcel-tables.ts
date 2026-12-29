import { BY_BUSINESS } from './by-business';

/** The carriers tables (P5.S1, D5105, D5109): connected accounts, dispatch batches, parcels and what is asked about them (P5.S2). Counted from P5 on. */
export const CARRIERS_TABLE_COUNTS = {
  carrier_account: BY_BUSINESS('carrier_account'),
  dispatch_batch: BY_BUSINESS('dispatch_batch'),
  parcel: BY_BUSINESS('parcel'),
  parcel_action: BY_BUSINESS('parcel_action'),
  // P5.S6: only a real Maystro dispatch fills it; carriers' own integration tests prove its isolation.
  carrier_product: BY_BUSINESS('carrier_product'),
} as const;

/** The tracking tables (P5.S2): a parcel's history, the event keys already heard and the label PDFs asked for. */
export const TRACKING_TABLE_COUNTS = {
  parcel_event: BY_BUSINESS('parcel_event'),
  parcel_event_key: BY_BUSINESS('parcel_event_key'),
  parcel_end: BY_BUSINESS('parcel_end'),
  parcel_end_correction: BY_BUSINESS('parcel_end_correction'),
  parcel_label_job: BY_BUSINESS('parcel_label_job'),
} as const;

/** The returns tables (P5.S3): returns, the units they expect and what became of them. */
export const RETURNS_TABLE_COUNTS = {
  return_record: BY_BUSINESS('return_record'),
  return_record_item: BY_BUSINESS('return_record_item'),
  return_record_line: BY_BUSINESS('return_record_line'),
} as const;
