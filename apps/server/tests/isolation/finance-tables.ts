import { BY_BUSINESS } from './by-business';

export const FINANCE_TABLE_COUNTS = {
  wallet: BY_BUSINESS('wallet'),
  wallet_transaction: BY_BUSINESS('wallet_transaction'),
  finance_key: BY_BUSINESS('finance_key'),
  carrier_charge_entry: BY_BUSINESS('carrier_charge_entry'),
  carrier_collection: BY_BUSINESS('carrier_collection'),
  carrier_collection_difference: BY_BUSINESS('carrier_collection_difference'),
  carrier_collection_order: BY_BUSINESS('carrier_collection_order'),
  finance_due: BY_BUSINESS('finance_due'),
  finance_due_entry: BY_BUSINESS('finance_due_entry'),
  finance_settings: BY_BUSINESS('finance_settings'),
  expense: BY_BUSINESS('expense'),
  expense_amount: BY_BUSINESS('expense_amount'),
  expense_change: BY_BUSINESS('expense_change'),
  expense_entry: BY_BUSINESS('expense_entry'),
  ad_spend: BY_BUSINESS('ad_spend'),
  exchange_rate: BY_BUSINESS('exchange_rate'),
} as const;
