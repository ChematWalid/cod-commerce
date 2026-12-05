import { SPAM_RULE_SCHEMA, SPAM_RULE_TEMPLATES, ruleDraftSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  conditionOn,
  defaultValueOf,
  draftOf,
  emptyForm,
  fieldOf,
  fieldsThatCannotHold,
  formOf,
  isChanged,
  withAddedCondition,
  withField,
  withOp,
  withoutCondition,
  withValue,
} from '../../dashboard/model/rule-draft';

const counter = (): (() => string) => {
  let next = 0;
  return () => `k${String(next++)}`;
};

const field = (id: string) => {
  const found = fieldOf(SPAM_RULE_SCHEMA, id);
  if (found === undefined) throw new Error(`the schema has no field ${id}`);
  return found;
};

describe('rule draft model', () => {
  it('starts a new rule with one row on the first available field', () => {
    // Act
    const form = emptyForm(SPAM_RULE_SCHEMA, counter());

    // Assert
    expect(form.conditions).toHaveLength(1);
    expect(form.conditions[0]).toMatchObject({ key: 'k0', field: 'name', op: 'contains', value: [] });
  });

  it('starts each value type at an empty or lowest value, and a none type at no value', () => {
    // Assert
    expect(defaultValueOf({ type: 'int', min: 3, max: 9 })).toBe(3);
    expect(defaultValueOf({ type: 'int_range', min: 1, max: 9 })).toEqual({ min: 1, max: 9 });
    expect(defaultValueOf({ type: 'enum', options: ['home', 'desk'] })).toBe('home');
    expect(defaultValueOf({ type: 'windowed_count', windows: ['1h', '6h'], min: 2, max: 50 })).toEqual({
      count: 2,
      window: '1h',
    });
    expect(defaultValueOf({ type: 'none' })).toBeUndefined();
    expect(defaultValueOf({ type: 'phone_list' })).toEqual([]);
  });

  it('gives a row its new field first op and starting value, keeping its key', () => {
    // Arrange
    const form = emptyForm(SPAM_RULE_SCHEMA, counter());

    // Act
    const next = withField(form, 'k0', field('quantity'));

    // Assert
    expect(next.conditions[0]).toEqual({ key: 'k0', field: 'quantity', op: 'gte', value: 1 });
  });

  it('keeps the value when the new op takes the same kind and resets it when it does not', () => {
    // Arrange
    const quantity = field('quantity');
    const form = withValue(
      { ...emptyForm(SPAM_RULE_SCHEMA, counter()), conditions: [conditionOn(quantity, 'a')] },
      'a',
      7,
    );

    // Act
    const same = withOp(form, 'a', quantity, 'lte');
    const other = withOp(form, 'a', quantity, 'between');

    // Assert
    expect(same.conditions[0]?.value).toBe(7);
    expect(other.conditions[0]?.value).toEqual({ min: 1, max: 1000 });
  });

  it('adds a row on the first available field and removes a row by key', () => {
    // Arrange
    const mint = counter();
    const form = emptyForm(SPAM_RULE_SCHEMA, mint);

    // Act
    const added = withAddedCondition(form, SPAM_RULE_SCHEMA, mint);
    const removed = withoutCondition(added, 'k0');

    // Assert
    expect(added.conditions.map(({ key }) => key)).toEqual(['k0', 'k1']);
    expect(removed.conditions.map(({ key }) => key)).toEqual(['k1']);
  });

  it('sends the form without its row keys and with the name trimmed', () => {
    // Arrange
    const form = { ...emptyForm(SPAM_RULE_SCHEMA, counter()), name: '  Junk  ' };

    // Act
    const body = draftOf(form);

    // Assert
    expect(body).toEqual({
      name: 'Junk',
      enabled: true,
      action: 'flag',
      conditions: [{ field: 'name', op: 'contains', value: [] }],
    });
  });

  it('leaves out the value of a condition that takes none', () => {
    // Arrange
    const form = { ...emptyForm(SPAM_RULE_SCHEMA, counter()), conditions: [conditionOn(field('network'), 'n')] };

    // Act
    const [condition] = draftOf(form).conditions;

    // Assert
    expect(condition).toEqual({ field: 'network', op: 'abroad' });
  });

  it('reads a change only when something the server stores differs', () => {
    // Arrange
    const saved = formOf(
      SPAM_RULE_TEMPLATES[0]?.rule ?? { name: '', enabled: true, action: 'flag', conditions: [] },
      counter(),
    );
    const rekeyed = formOf(draftOf(saved), counter());

    // Assert
    expect(isChanged(rekeyed, saved)).toBe(false);
    expect(isChanged({ ...saved, name: `${saved.name} ` }, saved)).toBe(false);
    expect(isChanged({ ...saved, enabled: !saved.enabled }, saved)).toBe(true);
  });

  it('lists the fields of a rule that cannot hold an order, once each', () => {
    // Arrange
    const ip = field('ip_orders');
    const form = {
      ...emptyForm(SPAM_RULE_SCHEMA, counter()),
      conditions: [conditionOn(ip, 'a'), conditionOn(ip, 'b')],
    };

    // Assert
    expect(fieldsThatCannotHold(form, SPAM_RULE_SCHEMA)).toEqual(['ip_orders']);
  });

  it('turns every ready-made rule into a form and back into the draft the server accepts', () => {
    for (const { rule } of SPAM_RULE_TEMPLATES) {
      // Act
      const body = draftOf(formOf(rule, counter()));

      // Assert
      expect(ruleDraftSchema.safeParse(body).success).toBe(true);
    }
  });
});
