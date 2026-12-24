import { SPAM_RULE_SCHEMA, type SpamRuleCondition } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  compileCondition,
  conditionMatches,
  RULE_PREDICATES,
  withoutDeadPrefixes,
} from '../../domain/rules/predicates';
import type { RuleSubject } from '../../domain/rules/subject';
import { countedList } from '../fakes/counted-list';

/** A buyer in Algiers ordering 5 units home, from Facebook's app, 8 s to fill, 3 submits and 2 numbers in the hour. */
const SUBJECT: RuleSubject = {
  name: 'Amina Benali',
  address: 'Cité 200 Logements, Bâtiment B — حي النصر',
  phoneE164: '+213555123456',
  wilayaCode: 16,
  quantity: 5,
  delivery: 'home',
  source: 'facebook',
  fillSeconds: 8,
  app: 'facebook',
  velocity: {
    device_orders: { '1h': 3, '6h': 3, '24h': 4, '7d': 9 },
    device_phones: { '1h': 2, '6h': 2, '24h': 2, '7d': 3 },
  },
};

const UNKNOWN: RuleSubject = { ...SUBJECT, address: null, fillSeconds: null, app: null, velocity: null };

const when = (field: string, op: string, value?: unknown): SpamRuleCondition => ({ field, op, value });

describe('rule predicates (D4602, D4610 a)', () => {
  it('has a predicate for every op of every available field of schema.json', () => {
    // Arrange
    const ops = SPAM_RULE_SCHEMA.fields
      .filter(({ available }) => available)
      .flatMap(({ id, ops: fieldOps }) => fieldOps.map(({ op }) => `${id}:${op}`));

    // Act
    const missing = ops.filter((key) => !(key in RULE_PREDICATES));

    // Assert
    expect(missing).toEqual([]);
  });

  it.each([
    ['name contains, any case', when('name', 'contains', ['xyz', 'BENA']), true],
    ['name contains nothing listed', when('name', 'contains', ['karim']), false],
    ['name contains_word a whole word', when('name', 'contains_word', ['amina']), true],
    ['name contains_word never a word part', when('name', 'contains_word', ['ben']), false],
    ['address contains, accents folded', when('address', 'contains', ['batiment b']), true],
    ['address contains, Arabic folded', when('address', 'contains', ['النَّصر']), true],
    ['address contains_word an Arabic word', when('address', 'contains_word', ['حي']), true],
    ['address contains_word a phrase', when('address', 'contains_word', ['200 logements']), true],
    ['phone in_list, local spelling', when('phone', 'in_list', ['0555 12 34 56']), true],
    ['phone in_list, another number', when('phone', 'in_list', ['0555123457']), false],
    ['phone starts_with the local prefix', when('phone', 'starts_with', ['05551']), true],
    ['phone starts_with the E.164 prefix', when('phone', 'starts_with', ['+2135551']), true],
    ['phone starts_with the bare country prefix', when('phone', 'starts_with', ['2135551']), true],
    ['phone starts_with another prefix', when('phone', 'starts_with', ['0666']), false],
    ['wilaya in_list', when('wilaya', 'in_list', [31, 16]), true],
    ['wilaya not in_list', when('wilaya', 'in_list', [31]), false],
    ['quantity gte at the bound', when('quantity', 'gte', 5), true],
    ['quantity gte above', when('quantity', 'gte', 6), false],
    ['quantity lte at the bound', when('quantity', 'lte', 5), true],
    ['quantity lte below', when('quantity', 'lte', 4), false],
    ['quantity between inside', when('quantity', 'between', { min: 5, max: 9 }), true],
    ['quantity between outside', when('quantity', 'between', { min: 1, max: 4 }), false],
    ['delivery is home', when('delivery', 'is', 'home'), true],
    ['delivery is desk', when('delivery', 'is', 'desk'), false],
    ['source in_list', when('source', 'in_list', ['tiktok', 'facebook']), true],
    ['source not in_list', when('source', 'in_list', ['direct']), false],
    ['fill_time lte at the bound', when('fill_time', 'lte', 8), true],
    ['fill_time lte below', when('fill_time', 'lte', 7), false],
    ['app in_list', when('app', 'in_list', ['facebook']), true],
    ['app not in_list', when('app', 'in_list', ['browser']), false],
    ['device_orders gte in the window', when('device_orders', 'gte', { count: 3, window: '1h' }), true],
    ['device_orders gte over the window', when('device_orders', 'gte', { count: 5, window: '24h' }), false],
    ['device_phones gte in the window', when('device_phones', 'gte', { count: 3, window: '7d' }), true],
    ['device_phones gte over the window', when('device_phones', 'gte', { count: 3, window: '24h' }), false],
    ['an unknown window', when('device_orders', 'gte', { count: 1, window: '2d' }), false],
    ['an unavailable field', when('product', 'has_any', ['1']), false],
    ['an unknown op', when('quantity', 'eq', 5), false],
    ['an empty text', when('name', 'contains', ['  ']), false],
    ['a value of the wrong type', when('quantity', 'gte', '5'), false],
  ])('%s', (_case, condition, expected) => {
    expect(conditionMatches(condition, SUBJECT)).toBe(expected);
  });

  it.each([
    when('address', 'contains', ['a']),
    when('fill_time', 'lte', 120),
    when('app', 'in_list', ['facebook', 'browser', 'other_app']),
    when('device_orders', 'gte', { count: 2, window: '7d' }),
    when('device_phones', 'gte', { count: 2, window: '7d' }),
  ])('never matches $field $op on an unknown fact', (condition) => {
    expect(conditionMatches(condition, UNKNOWN)).toBe(false);
  });

  it.each([
    ['name', 'contains', ['xyz', 'karim', 'bena']],
    ['address', 'contains_word', ['nowhere', 'logements']],
    ['phone', 'in_list', ['0555 12 34 56', '0666000000']],
    ['phone', 'starts_with', ['0777', '05551']],
    ['wilaya', 'in_list', [31, 16]],
  ])(
    'prepares the values of %s %s once, then matches any number of orders without reading them again',
    (field, op, values) => {
      // Arrange
      const { list, reads } = countedList<unknown>(values);
      const matches = compileCondition(when(field, op, list));
      const afterCompile = reads();

      // Act
      for (let order = 0; order < 100; order += 1) matches(SUBJECT);

      // Assert
      expect(afterCompile).toBeGreaterThan(0);
      expect(reads()).toBe(afterCompile);
      expect(matches(SUBJECT)).toBe(true);
    },
  );
});

describe('saved phone prefixes (issue 576)', () => {
  it('drops the ones no number can start with and keeps the others', () => {
    const saved = { field: 'phone', op: 'starts_with', value: ['0033', '0555'] } as const;

    expect(withoutDeadPrefixes(saved)).toEqual({ ...saved, value: ['0555'] });
  });

  it('passes a stored null entry through instead of throwing', () => {
    expect(withoutDeadPrefixes(null)).toBeNull();
  });
});
