import { SimulatorPlugin } from '@cod/plugin-simulator';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { declaredRoutesOf, tablesOf } from '../isolation/plugin-census';
import { SIMULATOR_SWEEP } from '../isolation/simulator-operations';
import { SIMULATOR_TABLES } from '../isolation/tenant-tables';

describe('the simulator isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutesOf(SimulatorPlugin);

    expect(declared.length).toBeGreaterThan(0);
    expect(SIMULATOR_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    expect(SIMULATOR_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0)).toEqual([]);
  });

  it('counts every table the simulator plugin registers', () => {
    expect([...SIMULATOR_TABLES].sort()).toEqual(tablesOf(SimulatorPlugin).sort());
  });
});
