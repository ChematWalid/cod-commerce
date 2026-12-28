import { TrackingPlugin } from '@cod/plugin-tracking';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { declaredRoutesOf, tablesOf } from '../isolation/plugin-census';
import { TRACKING_TABLES } from '../isolation/tenant-tables';
import { TRACKING_SWEEP } from '../isolation/tracking-operations';

describe('the tracking isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutesOf(TrackingPlugin);

    expect(declared.length).toBeGreaterThan(0);
    expect(TRACKING_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    expect(TRACKING_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0)).toEqual([]);
  });

  it('counts every table the tracking plugin registers', () => {
    expect([...TRACKING_TABLES].sort()).toEqual(tablesOf(TrackingPlugin).sort());
  });
});
