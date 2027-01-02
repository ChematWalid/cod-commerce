import { describe, expect, it, vi } from 'vitest';
import { keepFocusIn } from '../../dashboard/model/keep-focus-in';

const BODY = {};
const listWhile = (activeElement: object) => ({ ownerDocument: { body: BODY, activeElement }, focus: vi.fn() });

describe('the focus after a row has left the list', () => {
  it('goes to the list when the focused button went with its row', () => {
    const list = listWhile(BODY);

    keepFocusIn(list);

    expect(list.focus).toHaveBeenCalledOnce();
  });

  it('stays where staff put it', () => {
    const list = listWhile({});

    keepFocusIn(list);

    expect(list.focus).not.toHaveBeenCalled();
  });
});
