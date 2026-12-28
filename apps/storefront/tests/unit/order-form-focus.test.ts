import { afterEach, describe, expect, it, vi } from 'vitest';
import { goToOrderForm, holdsFocus } from '../../src/client/order-form-focus';

const focusable = (field: object | null = null) => ({
  scrollIntoView: vi.fn(),
  focus: vi.fn(),
  querySelector: () => field,
});

function pageWith(form: object | null): void {
  vi.stubGlobal('document', { getElementById: () => form });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('"Order now"', () => {
  it('goes to the first field of the form', () => {
    const field = { focus: vi.fn() };
    const form = focusable(field);
    pageWith(form);

    goToOrderForm();

    expect(field.focus).toHaveBeenCalledOnce();
    expect(form.focus).not.toHaveBeenCalled();
  });

  it('goes to the notice that stands in place of the form', () => {
    const notice = focusable();
    pageWith(notice);

    goToOrderForm();

    expect(notice.focus).toHaveBeenCalledOnce();
  });
});

describe('holdsFocus', () => {
  const inside = {};
  const form = { contains: (element: unknown) => element === inside } as unknown as Element;

  it.each([
    ['inside', inside, true],
    ['elsewhere', {}, false],
  ])('tells whether focus is %s', (_where, activeElement, expected) => {
    vi.stubGlobal('document', { activeElement });

    expect(holdsFocus(form)).toBe(expected);
  });
});
