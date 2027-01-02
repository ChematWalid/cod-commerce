import { describe, expect, it } from 'vitest';
import { BEFORE, BUSINESS, FROM } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { overRows, sameNumbers } from '../../../order-intake/tests/integration/given-rows-kit';
import { CHANGE_COUNT_SQL } from '../../infrastructure/profit-changes.sql';
import { REPORT_ROWS_SQL } from '../../infrastructure/report-rows.sql';
import { type EventName, EVENT_NAMES, EVENTS, type Moment, profitWorld } from '../fakes/profit-history';
import { type ProfitWorld, profitRows } from '../fakes/profit-world';

const kit = financeKit(1011);
const HISTORIES = 200;
const EVENTS_IN_TIME = 5;
const OPENINGS: readonly (readonly EventName[])[] = [
  [],
  ['deliver'],
  ['deliver', 'takeBack'],
  ['deliver', 'collect', 'correctEnd'],
];
const RANGE = [BUSINESS, FROM, BEFORE, null];
const NEVER_MOVES_A_PAST_RANGE: readonly EventName[] = ['comeBack', 'takeBack', 'collect'];
const TIMEOUT_MS = 180_000;

const padded = (day: number): string => String(day).padStart(2, '0');
const inDecember = (day: number): string => `2026-12-${padded(day)}T10:00:00.000Z`;
const inJanuary = (day: number): string => `2027-01-${padded(day)}T10:00:00.000Z`;

describe('nothing moves unexplained', { timeout: TIMEOUT_MS }, () => {
  const figuresOf = (world: ProfitWorld) =>
    overRows(kit.sql)<object>(`${REPORT_ROWS_SQL} ORDER BY 1, 2, 3, 4`, RANGE, profitRows(world));
  const changesOf = async (world: ProfitWorld): Promise<number | undefined> =>
    (await overRows(kit.sql)<{ changes: number }>(CHANGE_COUNT_SQL, [...RANGE, true], profitRows(world)))[0]?.changes;

  it('over random histories, a past range that reads otherwise than at its end always says why', async () => {
    const upTo = sameNumbers(6_444);
    const moved = new Set<EventName>();
    const unexplained: (readonly (EventName | undefined)[])[] = [];
    const shuffled = (): EventName[] =>
      EVENT_NAMES.map((name) => ({ name, turn: upTo(1_000) }))
        .sort((one, other) => one.turn - other.turn)
        .map(({ name }) => name);
    const live = (world: ProfitWorld, moment: Moment, names: readonly EventName[]): EventName | undefined =>
      names.find((name) => EVENTS[name](world, moment, upTo));

    for (let history = 0; history < HISTORIES; history += 1) {
      const world = profitWorld(upTo);
      const opening = OPENINGS[upTo(OPENINGS.length - 1)] ?? [];
      const lived = Array.from({ length: EVENTS_IN_TIME }, (_, index) => {
        const at = inDecember(2 + 3 * index);
        return live(world, { now: at, at }, [...opening.slice(index, index + 1), ...shuffled()]);
      });
      const atItsEnd = await figuresOf(world);
      expect(await changesOf(world), lived.join()).toBe(0);

      const now = inJanuary(6);
      const at = upTo(3) === 0 ? inJanuary(2) : inDecember(1 + upTo(upTo(29)));
      const next = EVENT_NAMES[history % EVENT_NAMES.length] ?? 'deliver';
      const late = live(world, { now, at }, [next, ...shuffled()]);

      if (JSON.stringify(await figuresOf(world)) === JSON.stringify(atItsEnd)) continue;
      if (late !== undefined) moved.add(late);
      if ((await changesOf(world)) === 0) unexplained.push([...lived, late]);
    }

    expect(unexplained).toEqual([]);
    expect([...moved].sort()).toEqual(EVENT_NAMES.filter((name) => !NEVER_MOVES_A_PAST_RANGE.includes(name)).sort());
  });
});
