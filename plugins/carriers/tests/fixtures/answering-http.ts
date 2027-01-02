import type { CarrierHttpOf } from '../../application/answer-within';
import type { CarrierWork } from '../../application/carrier-calls';

export const ANSWERING_HTTP: CarrierHttpOf = () => ({
  request: () => Promise.resolve({ status: 200, headers: {}, body: new Uint8Array() }),
});

export const askingTheCarrier: CarrierWork<number> = async (_adapter, _account, { http }) =>
  (await http.request('https://api.example.dz/v1', { method: 'GET' })).status;
