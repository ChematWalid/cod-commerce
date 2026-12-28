import { BY_BUSINESS } from './by-business';

export const FINANCE_TABLE_COUNTS = {
  wallet: BY_BUSINESS('wallet'),
  wallet_transaction: BY_BUSINESS('wallet_transaction'),
  finance_key: BY_BUSINESS('finance_key'),
  carrier_charge_entry: BY_BUSINESS('carrier_charge_entry'),
  finance_settings: BY_BUSINESS('finance_settings'),
} as const;
