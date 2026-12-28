import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cartLineInfoId } from '../../src/cart/constants';
import { goToCartLine, goToOrderForm, holdsFocus } from '../../src/client/order-form-focus';

const focusable = (field: object | null = null) => ({
  scrollIntoView: vi.fn(),
  focus: vi.fn(),
  querySelector: () => field,
});

function pageWith(form: object | null): void {
  vi.stubGlobal('document', { getElementById: () => form });
}

const buyerWantsLessMotion = (matches: boolean): void => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches }) });
};

beforeEach(() => {
  buyerWantsLessMotion(false);
});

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

describe('the way there', () => {
  it.each([
    ['glides', false, 'smooth'],
    ['jumps for a buyer who asked for less motion', true, 'instant'],
  ])('%s', (_name, lessMotion, behavior) => {
    const form = focusable();
    pageWith(form);
    buyerWantsLessMotion(lessMotion);

    goToOrderForm();

    expect(form.scrollIntoView).toHaveBeenCalledWith({ behavior, block: 'start' });
  });
});

describe('a refused cart line', () => {
  it('is brought into view and takes the focus', () => {
    const line = focusable();
    const getElementById = vi.fn(() => line);
    vi.stubGlobal('document', { getElementById });

    goToCartLine('6001');

    expect(getElementById).toHaveBeenCalledWith(cartLineInfoId('6001'));
    expect(line.scrollIntoView).toHaveBeenCalledOnce();
    expect(line.focus).toHaveBeenCalledWith({ preventScroll: true });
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
