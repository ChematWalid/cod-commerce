import {
  isParcelEnd,
  type ParcelActionKind,
  type ParcelState,
  TRACKING_ACTION_CODES as A,
  TRACKING_ERROR_CODES as C,
  TRACKING_STATUSES,
  type TrackingStatus,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { refusalOf, stageAllows } from '../../domain/parcel-action-rules';

const ABLE = { usesNetwork: true, undispatch: true, validation: true, polling: true };
const at = (trackingStatus: TrackingStatus | null, state: ParcelState = 'dispatched') => ({ state, trackingStatus });

describe('what a parcel can be asked', () => {
  it.each<[ParcelActionKind, readonly TrackingStatus[]]>([
    ['undispatch', ['awaiting-validation', 'to-desk', 'in-desk']],
    ['validate', ['awaiting-validation']],
    ['refresh', TRACKING_STATUSES.filter((status) => !isParcelEnd(status))],
  ])('allows %s at its own stages only', (kind, stages) => {
    expect(TRACKING_STATUSES.filter((status) => stageAllows(kind, status))).toEqual(stages);
    expect(stageAllows(kind, null)).toBe(false);
  });

  it.each([
    ['no parcel', null, ABLE, C.NOT_FOUND],
    ['a parcel given up', at('to-desk', 'undispatched'), ABLE, C.NOT_FOUND],
    ['one still being sent', at(null, 'dispatching'), ABLE, C.PARCEL_BUSY],
    ['a delivered one', at('delivered'), ABLE, C.PARCEL_FINISHED],
    ['a lost one', at('lost'), ABLE, C.PARCEL_FINISHED],
    ['a carrier that cannot', at('to-desk'), { ...ABLE, undispatch: false }, A.NOT_SUPPORTED],
    ['a carrier account that is gone', at('to-desk'), undefined, A.NOT_SUPPORTED],
    ['one on its way', at('in-transit'), ABLE, A.STAGE_NOT_ELIGIBLE],
    ['one at the desk', at('in-desk'), ABLE, null],
  ])('says why an undispatch is refused: %s', (_case, parcel, carrier, code) => {
    expect(refusalOf('undispatch', parcel, carrier)).toBe(code);
  });
});
