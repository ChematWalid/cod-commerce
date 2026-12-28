import { SIMULATION_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { failedChangeOf, SimulationApiError } from '../../dashboard/model/errors';

describe('a failed study change', () => {
  it('keeps the editor open and only warns when the server did not answer in time', () => {
    const timedOut = new DOMException('The operation timed out.', 'TimeoutError');

    expect(failedChangeOf(timedOut)).toEqual({
      mayHaveSaved: true,
      refused: false,
      toastId: null,
      closesEditor: false,
    });
  });

  it('closes the editor when the study no longer exists', () => {
    expect(failedChangeOf(new SimulationApiError(404, C.NOT_FOUND))).toEqual({
      mayHaveSaved: false,
      refused: true,
      toastId: 'simulator.error-not-found',
      closesEditor: true,
    });
  });

  it('keeps the typed values when the study is refused', () => {
    expect(failedChangeOf(new SimulationApiError(409, C.FULL))).toEqual({
      mayHaveSaved: false,
      refused: true,
      toastId: 'simulator.error-full',
      closesEditor: false,
    });
  });

  it.each([new TypeError('Failed to fetch'), new SimulationApiError(502, undefined)])(
    'may have been saved when no refusal says otherwise: %s',
    (error) => {
      expect(failedChangeOf(error)).toMatchObject({ refused: false, toastId: 'simulator.error-generic' });
    },
  );
});
