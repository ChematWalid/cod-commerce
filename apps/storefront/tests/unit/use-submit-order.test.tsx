import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitResult } from '../../src/checkout/submit-order';
import { type OrderSubmitter, type SubmitRequest, useSubmitOrder } from '../../src/checkout/use-submit-order';

const submitOrder = vi.hoisted(() => vi.fn<() => Promise<SubmitResult>>());
vi.mock('../../src/checkout/submit-order', () => ({ submitOrder }));
vi.mock('../../src/checkout/attribution', () => ({ captureSessionAttribution: () => undefined }));

const REQUEST = {
  mode: 'product',
  state: {},
  lines: [],
  codes: [],
  held: { quote: null },
  adopt: () => undefined,
} as unknown as SubmitRequest;

/** The hook's submitter, rendered once on the server: its callbacks still work after the render. */
function renderSubmitter(): OrderSubmitter {
  let submitter: OrderSubmitter | undefined;
  function Probe() {
    submitter = useSubmitOrder(() => Promise.resolve(undefined));
    return null;
  }
  renderToStaticMarkup(<Probe />);
  if (submitter === undefined) throw new Error('hook did not render');
  return submitter;
}

describe('useSubmitOrder', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { fetch: vi.fn(), localStorage: null, location: { assign: vi.fn() } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    submitOrder.mockReset();
  });

  it('sends one order when the buyer taps twice before the first answer (#334)', () => {
    // Arrange
    submitOrder.mockReturnValue(new Promise(() => undefined));
    const submitter = renderSubmitter();
    // Act
    submitter.submit(REQUEST);
    submitter.submit(REQUEST);
    // Assert
    expect(submitOrder).toHaveBeenCalledTimes(1);
  });

  it('lets the buyer submit again once the first submit failed', async () => {
    // Arrange
    submitOrder.mockResolvedValueOnce({ ok: false, reason: 'failed' });
    submitOrder.mockReturnValueOnce(new Promise(() => undefined));
    const submitter = renderSubmitter();
    // Act
    submitter.submit(REQUEST);
    await new Promise((resolve) => setTimeout(resolve, 0));
    submitter.submit(REQUEST);
    // Assert
    expect(submitOrder).toHaveBeenCalledTimes(2);
  });
});
