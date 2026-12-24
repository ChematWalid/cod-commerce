import { CARRIER_ACCOUNT_ERROR_CODES, type CarrierCatalogueView, CARRIER_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import type { CarrierCall } from './carriers-sweep';
import type { Exchange } from './http';

interface ExperimentalCarrier {
  readonly system: string;
  readonly fields: Readonly<Record<string, string>>;
}

/** A connection of each experimental carrier that only its flag can refuse. */
export const EXPERIMENTAL_CARRIERS: readonly ExperimentalCarrier[] = [
  { system: 'yalidine', fields: { apiId: 'synthetic', apiToken: 'synthetic', departureWilaya: '16' } },
  { system: 'ecotrack', fields: { baseUrl: 'https://carrier.example', apiToken: 'synthetic' } },
  { system: 'dhd', fields: { apiToken: 'synthetic' } },
];

/** Asserts that `send`'s caller sees the carrier as coming soon and cannot connect it: its flag starts off (P5.S4). */
export async function expectCarrierClosed(
  { system, fields }: ExperimentalCarrier,
  send: (method: 'GET' | 'POST', call: CarrierCall) => Promise<Exchange>,
): Promise<void> {
  const connect = { system, fields, autoValidate: false, writeOpeningNote: false, openingAllowed: false };
  const shown = await send('GET', { path: CARRIER_ROUTES.catalogue });
  const refusal = await send('POST', { path: CARRIER_ROUTES.accounts, body: connect });

  const systems = (shown.body as CarrierCatalogueView).families.flatMap((family) => family.systems);
  expect(systems.find(({ key }) => key === system)?.status).toBe('coming_soon');
  expect(refusal).toMatchObject({ status: 422, body: { code: CARRIER_ACCOUNT_ERROR_CODES.SYSTEM_UNAVAILABLE } });
}
