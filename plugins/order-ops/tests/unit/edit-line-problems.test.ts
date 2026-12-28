import { describe, expect, it } from 'vitest';
import { editedCartOf, problemsAsSentOf } from '../../domain/edit/cart';

describe('the problems of an edited cart', () => {
  const RED = [{ variantId: '31', quantity: 1 }];
  const BLUE = [{ variantId: '32', quantity: 1 }];
  const packOf = (contents: typeof RED) => ({ variantId: '90', quantity: 1, contents });
  const sent = [packOf(RED), packOf(RED), packOf(BLUE)];
  const edited = editedCartOf({ lines: [], addons: [] }, { lines: sent });
  const problem = { variantId: '90', reason: 'pack-changed' as const };

  it('name the line the agent sent, though equal lines are priced as one', () => {
    expect(edited.lines).toHaveLength(2);
    expect(problemsAsSentOf([{ ...problem, line: 1 }], edited, sent)).toEqual([{ ...problem, line: 2 }]);
  });

  it('name no line when the edit sent none, or when the problem is about none', () => {
    expect(problemsAsSentOf([{ ...problem, line: 0 }], edited, undefined)).toEqual([problem]);
    expect(problemsAsSentOf([problem, { ...problem, line: null }], edited, sent)).toEqual([problem, problem]);
  });
});
