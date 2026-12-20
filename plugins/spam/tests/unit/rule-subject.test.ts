import { describe, expect, it } from 'vitest';
import { conditionMatches } from '../../domain/rules/predicates';
import { ruleSubjectOf } from '../../domain/rules/subject';
import { aDraft } from '../fakes/evaluator-world';

const FAST_FILL = { field: 'fill_time', op: 'lte', value: 3 };

describe('the rule subject of a submit (D4603)', () => {
  it('reads a form that saw no input (formMs 0) as filled in 0 seconds, so fill_time lte 3 matches (D4611)', () => {
    // Arrange
    const draft = { ...aDraft(), formMs: 0 };

    // Act
    const subject = ruleSubjectOf(draft, null);

    // Assert
    expect(subject.fillSeconds).toBe(0);
    expect(conditionMatches(FAST_FILL, subject)).toBe(true);
  });

  it('names the source `direct` when the storefront captured no attribution (D4612)', () => {
    // Arrange
    const draft = aDraft();
    delete draft.attribution;

    // Act
    const subject = ruleSubjectOf(draft, null);

    // Assert
    expect(subject.source).toBe('direct');
  });

  it('leaves the in-app browser unknown for an empty user agent, as for none', () => {
    // Arrange
    const empty = { ...aDraft(), userAgent: '' };
    const missing = aDraft();
    delete missing.userAgent;

    // Act
    const apps = [ruleSubjectOf(empty, null).app, ruleSubjectOf(missing, null).app];

    // Assert
    expect(apps).toEqual([null, null]);
  });
});
