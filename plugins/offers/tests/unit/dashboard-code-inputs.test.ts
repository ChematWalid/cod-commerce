import { INT_COLUMN_MAX } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { codeInputOf, generateInputOf } from '../../dashboard/model/code-inputs';

describe('offer code inputs', () => {
  it('keeps a usage limit up to what an integer column holds', () => {
    // Act
    const input = codeInputOf(' summer ', String(INT_COLUMN_MAX));
    // Assert
    expect(input).toEqual({ code: 'summer', usageLimit: INT_COLUMN_MAX });
  });

  it('refuses a code whose usage limit is over the integer cap', () => {
    // Act
    const input = codeInputOf('SUMMER', String(INT_COLUMN_MAX + 1));
    // Assert
    expect(input).toBeNull();
  });

  it('refuses generated codes whose count or limit is over the integer cap', () => {
    // Act
    const overCount = generateInputOf(String(INT_COLUMN_MAX + 1), 'x', '');
    const overLimit = generateInputOf('10', 'x', String(INT_COLUMN_MAX + 1));
    // Assert
    expect(overCount).toBeNull();
    expect(overLimit).toBeNull();
  });
});
