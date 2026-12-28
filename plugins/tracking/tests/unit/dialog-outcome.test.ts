import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { closesEndDialog, TrackingApiError } from '../../dashboard/model/errors';

const refused = (code: string) => new TrackingApiError(409, code);
const timeout = Object.assign(new Error('late'), { name: 'TimeoutError' });

describe('the dialog of how a parcel ended', () => {
  it.each([
    ['it was saved', null, true],
    ['the answer never came', timeout, true],
    ['the parcel has another end by now', refused(C.END_CHANGED), true],
    ['the parcel ended meanwhile', refused(C.PARCEL_FINISHED), true],
    ['the day is wrong', refused(C.LOST_DATE_INVALID), false],
    ['returns would be undone', refused(C.RETURNS_CONTRADICTED), false],
  ])('when %s, closes: %#', (_case, error, closes) => {
    expect(closesEndDialog(error)).toBe(closes);
  });
});
