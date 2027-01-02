import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { missingFieldsOf } from '../../domain/custom-fields/missing';
import { currentValuesOf, valuesAfter, type ValuedField } from '../../domain/custom-fields/values';

const field = (key: string, over: Partial<ValuedField & { required: boolean }> = {}) => ({
  key,
  kind: 'text' as const,
  options: null,
  required: false,
  active: true,
  ...over,
});

describe('missingFieldsOf', () => {
  it('names the required, active fields without a value, in the order given', () => {
    // Arrange
    const fields = [field('b', { required: true }), field('a', { required: true }), field('c', { required: true })];

    // Act
    const missing = missingFieldsOf(fields, { a: 'x' });

    // Assert
    expect(missing).toEqual(['b', 'c']);
  });

  it('counts an empty string as missing but a zero as given', () => {
    // Arrange
    const fields = [field('t', { required: true }), field('n', { required: true, kind: 'number' })];

    // Act
    const missing = missingFieldsOf(fields, { t: '', n: 0 });

    // Assert
    expect(missing).toEqual(['t']);
  });

  it('never requires an inactive or optional field', () => {
    // Arrange
    const fields = [field('off', { required: true, active: false }), field('opt')];

    // Act
    const missing = missingFieldsOf(fields, {});

    // Assert
    expect(missing).toEqual([]);
  });
});

describe('valuesAfter', () => {
  const fields = [
    field('note'),
    field('qty', { kind: 'number' }),
    field('size', { kind: 'choice', options: ['S', 'M'] }),
    field('old', { active: false }),
  ];

  it('changes the named fields and keeps every other value', () => {
    // Act
    const values = valuesAfter(fields, { note: 'before', old: 'kept' }, { qty: 2, size: 'M' });

    // Assert
    expect(values).toEqual({ note: 'before', old: 'kept', qty: 2, size: 'M' });
  });

  it.each([
    ['an unknown key', { nope: 'x' }],
    ['a key of an inactive field', { old: 'x' }],
    ['a text for a number field', { qty: '2' }],
    ['a number for a text field', { note: 2 }],
    ['a choice outside the options', { size: 'XL' }],
  ])('refuses %s', (_name, input) => {
    // Act
    const act = () => valuesAfter(fields, {}, input);

    // Assert
    expect(act).toThrow(expect.objectContaining({ code: C.INVALID_INPUT }));
  });

  it.each(['size', 'qty', 'note'])('lets an empty text clear the field %s', (key) => {
    // Act
    const values = valuesAfter(fields, { size: 'M', qty: 2, note: 'x' }, { [key]: '' });

    // Assert
    expect(values).toEqual(
      Object.fromEntries(Object.entries({ size: 'M', qty: 2, note: 'x' }).filter(([k]) => k !== key)),
    );
  });
});

describe('currentValuesOf', () => {
  it("drops a removed choice, another kind's value and a key of no field, keeping an inactive field's value", () => {
    // Arrange
    const fields = [
      field('size', { kind: 'choice', options: ['S', 'M'] }),
      field('qty', { kind: 'number' }),
      field('old', { active: false }),
      field('note'),
    ];

    // Act
    const values = currentValuesOf(fields, { size: 'XL', qty: '2', gone: 'x', old: 'kept', note: 'hi' });

    // Assert
    expect(values).toEqual({ old: 'kept', note: 'hi' });
  });
});
