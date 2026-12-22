import type { LookupAddress } from 'node:dns';
import { describe, expect, it } from 'vitest';
import * as browserEntry from '../src';
import { type HostResolver, publicAddressesOf, vetUrl, vettedLookup } from '../src/outbound-guard';

const PUBLIC = '93.184.216.34';
const HTTPS_ONLY = { allows: (port: number): boolean => port === 443 };
const resolverOf = (...addresses: string[]): HostResolver => ({ resolve: () => Promise.resolve(addresses) });

/** What a connection's lookup is told: the error, or the addresses. */
const lookedUp = (addressesOf: (hostname: string) => Promise<readonly string[]>, all: boolean): Promise<unknown> =>
  new Promise((resolve) => {
    vettedLookup(addressesOf, () => new Error('refused'))(
      'api.example.dz',
      { all },
      (error, address: string | LookupAddress[]) => {
        resolve(error ?? address);
      },
    );
  });

describe('the outbound guard (D2214, D5122)', () => {
  it('stays out of the package index, which browsers bundle', () => {
    expect(Object.keys(browserEntry)).not.toEqual(expect.arrayContaining(['vetUrl']));
    expect(Object.keys(browserEntry)).not.toEqual(expect.arrayContaining(['isPublicAddress']));
  });

  it('vets the port with the policy it is given', () => {
    expect(vetUrl('https://api.example.dz/v1', HTTPS_ONLY)).toMatchObject({ ok: true, port: 443 });
    expect(vetUrl('https://api.example.dz:8443/v1', HTTPS_ONLY)).toEqual({ ok: false });
  });

  it('answers the addresses of a name only when every one is public', async () => {
    expect(await publicAddressesOf('api.example.dz', resolverOf(PUBLIC))).toEqual([PUBLIC]);
    expect(await publicAddressesOf('api.example.dz', resolverOf(PUBLIC, '127.0.0.1'))).toBeNull();
    expect(await publicAddressesOf('api.example.dz', resolverOf())).toBeNull();
    const failing = { resolve: () => Promise.reject(new Error('ESERVFAIL 10.0.0.53')) };
    expect(await publicAddressesOf('api.example.dz', failing)).toBeNull();
  });

  it('hands a connection the vetted addresses, or the refusal and nothing else', async () => {
    const vetted = () => Promise.resolve([PUBLIC]);

    expect(await lookedUp(vetted, false)).toBe(PUBLIC);
    expect(await lookedUp(vetted, true)).toEqual([{ address: PUBLIC, family: 4 }]);
    for (const refusing of [() => Promise.resolve([]), () => Promise.reject(new Error('at 10.0.0.1'))]) {
      expect(await lookedUp(refusing, true)).toMatchObject({ message: 'refused' });
    }
  });
});
