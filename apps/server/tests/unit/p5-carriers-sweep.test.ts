import { CarriersPlugin } from '@cod/plugin-carriers';
import { describe, expect, it } from 'vitest';
import { CARRIER_SWEEP, sweptKey } from '../isolation/carriers-sweep';
import { declaredRoutesOf } from '../isolation/plugin-census';

describe('the carriers isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutesOf(CarriersPlugin);

    expect(declared.length).toBeGreaterThan(0);
    expect(CARRIER_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    const unprobed = CARRIER_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0);

    expect(unprobed).toEqual([]);
  });
});
