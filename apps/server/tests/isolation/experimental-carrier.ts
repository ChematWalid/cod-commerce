import { CARRIER_ACCOUNT_ERROR_CODES, type CarrierCatalogueView, CARRIER_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import type { CarrierCall } from './carriers-sweep';
import type { Exchange } from './http';

const SYSTEM = 'yalidine';
const CONNECT = {
  system: SYSTEM,
  autoValidate: false,
  writeOpeningNote: false,
  openingAllowed: false,
  fields: { apiId: 'synthetic', apiToken: 'synthetic', departureWilaya: '16' },
};

/** Asserts that `send`'s caller sees Yalidine as coming soon and cannot connect it: its flag starts off (P5.S4). */
export async function expectYalidineClosed(
  send: (method: 'GET' | 'POST', call: CarrierCall) => Promise<Exchange>,
): Promise<void> {
  const shown = await send('GET', { path: CARRIER_ROUTES.catalogue });
  const refusal = await send('POST', { path: CARRIER_ROUTES.accounts, body: CONNECT });

  const systems = (shown.body as CarrierCatalogueView).families.flatMap((family) => family.systems);
  expect(systems.find(({ key }) => key === SYSTEM)?.status).toBe('coming_soon');
  expect(refusal).toMatchObject({ status: 422, body: { code: CARRIER_ACCOUNT_ERROR_CODES.SYSTEM_UNAVAILABLE } });
}
