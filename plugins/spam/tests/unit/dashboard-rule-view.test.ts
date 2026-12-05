import { SPAM_ERROR_CODES, SPAM_RULE_ISSUES, SPAM_RULE_SCHEMA } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SpamApiError } from '../../dashboard/model/errors';
import { groupIssues, issueMessageIdOf, issueValuesOf, ruleIssuesOf } from '../../dashboard/model/rule-issues';
import { labelOf, opLabelOf, templateNameIdOf, wordsOr } from '../../dashboard/model/rule-labels';
import { entriesOf, movedIds, withEntries } from '../../dashboard/model/rule-list';
import { clausesOf, type SummaryWords } from '../../dashboard/model/rule-summary';

/** A catalogue with a few words; any other id comes back as itself, as `i18n._` does. */
const CATALOGUE: Readonly<Record<string, string>> = {
  'spam.rule.field.quantity': 'Quantity',
  'spam.rule.field.wilaya': 'Wilaya',
  'spam.rule.field.device_orders': 'Orders from the device',
  'spam.rule.op.gte': 'is at least',
  'spam.rule.op.in_list': 'is one of',
  'spam.rule.window.24h': '24 hours',
};
const translate = (id: string): string => CATALOGUE[id] ?? id;

const WORDS: SummaryWords = {
  label: (kind, id) => labelOf(translate, kind, id),
  op: (field, op) => opLabelOf(translate, field, op),
  list: (items) => items.join(' or '),
  range: (min, max) => `${String(min)} to ${String(max)}`,
  windowed: (count, window) => `${String(count)} within ${window}`,
};

describe('rule summaries', () => {
  it('writes each condition as a clause of the schema words', () => {
    // Act
    const clauses = clausesOf(
      [
        { field: 'quantity', op: 'gte', value: 5 },
        { field: 'wilaya', op: 'in_list', value: [9, 16] },
        { field: 'device_orders', op: 'gte', value: { count: 3, window: '24h' } },
      ],
      SPAM_RULE_SCHEMA,
      WORDS,
    );

    // Assert
    expect(clauses).toEqual([
      'Quantity is at least 5',
      'Wilaya is one of 09 or 16',
      'Orders from the device is at least 3 within 24 hours',
    ]);
  });

  it('words an op the way a field takes it where the language agrees them, and plainly otherwise', () => {
    // Arrange
    const feminine = (id: string): string => (id === 'spam.rule.op.in_list.wilaya' ? 'is one of (f)' : translate(id));

    // Act / Assert
    expect(opLabelOf(feminine, 'wilaya', 'in_list')).toBe('is one of (f)');
    expect(opLabelOf(feminine, 'phone', 'in_list')).toBe('is one of');
    expect(opLabelOf(translate, 'wilaya', 'in_list')).toBe('is one of');
  });

  it('shows an id the schema and the catalogue do not know as written, with its stored value', () => {
    // Act
    const [clause] = clausesOf([{ field: 'moon_phase', op: 'waxes', value: { phase: 2 } }], SPAM_RULE_SCHEMA, WORDS);

    // Assert
    expect(clause).toBe('moon_phase waxes {"phase":2}');
  });

  it('falls back to the raw id for a field the schema knows but the catalogue does not', () => {
    // Act
    const [clause] = clausesOf([{ field: 'fill_time', op: 'lte', value: 5 }], SPAM_RULE_SCHEMA, WORDS);

    // Assert
    expect(clause).toBe('fill_time lte 5');
  });

  it('falls back to a given text when a catalogue id has no words', () => {
    // Assert
    expect(wordsOr(translate, templateNameIdOf('junk-names'), 'Junk-looking names')).toBe('Junk-looking names');
    expect(wordsOr(translate, 'spam.rule.field.quantity', 'x')).toBe('Quantity');
  });
});

describe('rule refusals', () => {
  const refusal = new SpamApiError(400, SPAM_ERROR_CODES.INVALID_INPUT, undefined, [
    { path: 'name', code: SPAM_RULE_ISSUES.NAME_REQUIRED },
    { path: 'conditions', code: SPAM_RULE_ISSUES.NO_CONDITIONS },
    { path: 'conditions.1.value', code: SPAM_RULE_ISSUES.OUT_OF_RANGE, params: { min: 1, max: 9, nope: [1] } },
    { path: 'conditions.1.value', code: 'zod.invalid_type' },
    {
      path: 'conditions.0.value',
      code: SPAM_RULE_ISSUES.FIELD_UNAVAILABLE,
      params: { field: 'product', needs: 'a lookup' },
    },
    'not an issue',
  ]);

  it('reads the issues of a 400 and ignores anything that is not one', () => {
    // Act
    const issues = ruleIssuesOf(refusal);

    // Assert
    expect(issues.map(({ code }) => code)).toHaveLength(5);
    expect(issues[2]?.params).toEqual({ min: 1, max: 9 });
  });

  it('reads no issues from other refusals', () => {
    // Assert
    expect(ruleIssuesOf(new SpamApiError(409, SPAM_ERROR_CODES.RULES_FULL, undefined))).toEqual([]);
    expect(ruleIssuesOf(new Error('offline'))).toEqual([]);
    expect(ruleIssuesOf(new SpamApiError(400, SPAM_ERROR_CODES.INVALID_INPUT, undefined, 'text'))).toEqual([]);
  });

  it('sorts issues to the name, the rule and the row they belong to', () => {
    // Act
    const grouped = groupIssues(ruleIssuesOf(refusal));

    // Assert
    expect(grouped.name.map(({ code }) => code)).toEqual([SPAM_RULE_ISSUES.NAME_REQUIRED]);
    expect(grouped.rule.map(({ code }) => code)).toEqual([SPAM_RULE_ISSUES.NO_CONDITIONS]);
    expect(grouped.rows.get(1)?.map(({ code }) => code)).toEqual([SPAM_RULE_ISSUES.OUT_OF_RANGE, 'zod.invalid_type']);
    expect(grouped.rows.get(0)).toHaveLength(1);
  });

  it('says a known code by its own message and any other code generically', () => {
    // Assert
    expect(issueMessageIdOf(SPAM_RULE_ISSUES.OUT_OF_RANGE)).toBe('spam.rule.out-of-range');
    expect(issueMessageIdOf('zod.invalid_type')).toBe('spam.rule.issue-generic');
    expect(issueMessageIdOf('a.code.from.the.future')).toBe('spam.rule.issue-generic');
    // A phone prefix is short in digits, any other value in characters.
    expect(issueMessageIdOf(SPAM_RULE_ISSUES.VALUE_TOO_SHORT, 'phone_prefix_list')).toBe(
      'spam.rule.value-too-short-digits',
    );
    expect(issueMessageIdOf(SPAM_RULE_ISSUES.VALUE_TOO_SHORT, 'text_list')).toBe('spam.rule.value-too-short');
  });

  it('fills a message with limits as they are and ids of the schema in its words', () => {
    // Arrange
    const [first] = ruleIssuesOf(
      new SpamApiError(400, SPAM_ERROR_CODES.INVALID_INPUT, undefined, [
        { path: 'conditions.0.value', code: SPAM_RULE_ISSUES.UNKNOWN_OP, params: { field: 'quantity', op: 'gte' } },
      ]),
    );

    // Act
    const values = issueValuesOf(first ?? { path: '', code: '', params: {} }, translate);

    // Assert
    expect(values).toEqual({ field: 'Quantity', op: 'is at least' });
  });

  it('names what an unavailable field needs in the catalogue, or as the server wrote it', () => {
    // Arrange
    const issue = {
      path: '',
      code: SPAM_RULE_ISSUES.FIELD_UNAVAILABLE,
      params: { field: 'product', needs: 'a lookup' },
    };

    // Act
    const values = issueValuesOf(issue, translate);

    // Assert
    expect(values['needs']).toBe('a lookup');
  });
});

describe('rule list helpers', () => {
  it('moves a rule one place and never off either end', () => {
    // Assert
    expect(movedIds(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(movedIds(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(movedIds(['a', 'b', 'c'], 0, -1)).toBeNull();
    expect(movedIds(['a', 'b', 'c'], 2, 1)).toBeNull();
  });

  it('splits typed or pasted text at new lines, commas and semicolons and drops blanks', () => {
    // Assert
    expect(entriesOf('asdf, qwerty\n azerty;;  ، xxxx')).toEqual(['asdf', 'qwerty', 'azerty', 'xxxx']);
  });

  it('adds entries without repeating one already listed or typed twice', () => {
    // Assert
    expect(withEntries(['a'], ['a', 'b', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });
});
