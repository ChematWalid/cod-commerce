import { BUSINESS, STORE } from '../../../finance/tests/fakes/money-rows';

export const walletEntry = (type: string, amount: number, occurredAt: string) => ({
  ...{ businessId: BUSINESS, storeId: STORE, type, amount, currency: 'DZD', occurredAt, recordedAt: occurredAt },
});
