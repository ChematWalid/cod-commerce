import { describe, expect, it } from 'vitest';
import { OwnStepError, ownStep } from '../../application/own-step';
import { CARRIER_CALL_TIMEOUT_MS, OWN_STEP_TIMEOUT_MS } from '../../domain/constants';

describe('ownStep', () => {
  it('answers what the step answers', async () => {
    expect(await ownStep(Promise.resolve('saved'))).toBe('saved');
  });

  it('says a failure is ours', async () => {
    const away = new Error('database away');

    await expect(ownStep(Promise.reject(away))).rejects.toEqual(new OwnStepError(away));
  });

  it('gives up on a step that hangs, as ours, before the call is taken for unanswered', async () => {
    const hanging = ownStep(new Promise(() => undefined), 5);

    await expect(hanging).rejects.toMatchObject({ name: 'OwnStepError', cause: { name: 'OwnStepTimeoutError' } });
    // Two steps, before and after a lookup, still fit in one call.
    expect(2 * OWN_STEP_TIMEOUT_MS).toBeLessThan(CARRIER_CALL_TIMEOUT_MS);
  });
});
