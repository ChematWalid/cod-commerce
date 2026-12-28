import { ReturnsPlugin } from '@cod/plugin-returns';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { declaredRoutesOf, tablesOf } from '../isolation/plugin-census';
import { RETURNS_SWEEP } from '../isolation/returns-operations';
import { RETURNS_TABLES } from '../isolation/tenant-tables';

describe('the returns isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutesOf(ReturnsPlugin);

    expect(declared.length).toBeGreaterThan(0);
    expect(RETURNS_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    expect(RETURNS_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0)).toEqual([]);
  });

  it('counts every table the returns plugin registers', () => {
    expect([...RETURNS_TABLES].sort()).toEqual(tablesOf(ReturnsPlugin).sort());
  });
});
