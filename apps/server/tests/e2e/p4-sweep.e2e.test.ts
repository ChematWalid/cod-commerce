import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import {
  CUSTOMERS_SWEEP,
  ownerCall,
  type P4Rows,
  type P4SweptRoute,
  seedP4Rows,
  SPAM_SWEEP,
} from '../isolation/p4-sweep';
import { type SpamBusiness, spamSuite } from '../isolation/spam-world';
import { leaksIn } from './support/p5-sweep-checks';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const TABLES = [
  'intake_hold',
  'spam_block',
  'spam_allowed_phone',
  'spam_trusted_device',
  'spam_rule',
  'spam_settings',
  'cod_customer',
] as const;

const named = (routes: readonly P4SweptRoute[]) => routes.map((swept) => ({ swept, name: sweptKey(swept) }));
const ROUTES = [...SPAM_SWEEP, ...CUSTOMERS_SWEEP];
const READS_BEFORE_A_SAVES_THE_SAME_VALUES = ROUTES.filter(({ method }) => method === 'GET');
const SWEEP = named([...READS_BEFORE_A_SAVES_THE_SAME_VALUES, ...ROUTES.filter(({ method }) => method !== 'GET')]);

describe('P4 isolation sweep: every spam and customers route, as business A against the rows of B', () => {
  const world = spamSuite('p4-sweep', E2E_PORTS.p4Sweep);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let theirs: P4Rows;
  let before: unknown;

  const rowsOfB = async (): Promise<Record<string, unknown>> => {
    const read: Record<string, unknown> = {};
    for (const table of TABLES) {
      read[table] = await world.sql(`SELECT * FROM ${table} WHERE "businessId" = $1 ORDER BY 1`, [b.businessId]);
    }
    return read;
  };

  beforeAll(async () => {
    ({ a, b } = await world.init());
    theirs = await seedP4Rows(world, b);
    before = await rowsOfB();
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await world.destroy();
  });

  it.each(SWEEP.filter(({ swept }) => swept.own !== undefined))(
    '$name shows the rows of B to B, so a refusal below is not an empty world',
    async ({ swept }) => {
      const own = swept.own as NonNullable<P4SweptRoute['own']>;

      const answer = await ownerCall(world, b, swept.method, own.call(theirs));

      expect(answer.status).toBe(200);
      expect(JSON.stringify(answer.body)).toContain(theirs[own.shows]);
    },
  );

  it.each(SWEEP)('$name gives A nothing of B', async ({ swept }) => {
    const answer = await ownerCall(world, a, swept.method, swept.attack(theirs));

    expect(answer.status, JSON.stringify(answer.body)).toBe(swept.status);
    if (swept.code !== undefined) expect(answer.body).toMatchObject({ code: swept.code });
    expect(leaksIn(answer, theirs)).toEqual([]);
  });

  it('left every row of B as it was, through all the calls above', async () => {
    expect(await rowsOfB()).toEqual(before);
  });
});
