import { CARRIER_CHARGE_GUARDS_SQL } from '@cod/plugin-finance';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';

describe('the carrier charges migration', () => {
  it('makes the index and the append-only trigger the plugin exports, and nothing else like them', async () => {
    const statements: string[] = [];
    const runner = { query: (sql: string) => Promise.resolve(statements.push(sql)) } as unknown as QueryRunner;

    await new CarrierCharges1799300000000().up(runner);

    const guards = statements.filter((sql) => /INCLUDE|append_only/.test(sql));
    expect(guards).toEqual([...CARRIER_CHARGE_GUARDS_SQL]);
  });
});
