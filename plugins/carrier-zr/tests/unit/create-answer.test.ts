import { describe, expect, it } from 'vitest';
import { bulkAnswerOf, verdictOf } from '../../domain/create-answer';
import { problemTitleOf } from '../../domain/problems';
import { DUPLICATE, failed, ID, made } from '../fixtures/adapter-world';

const read = (successes: unknown[], failures: unknown[] = []) => verdictOf({ successes, failures }, '9001');

describe('verdictOf', () => {
  it('takes a yes only with a number to follow the parcel by', () => {
    expect(read([made()])).toEqual({ kind: 'accepted', id: ID, trackingNumber: 'zr-1' });
    for (const partial of [made({ trackingNumber: null }), { externalId: '9001' }])
      expect(read([partial])).toEqual({ kind: 'unclear' });
  });

  it.each([{}, { parcelId: 'x' }])('takes a yes that holds the number and no usable id', (rest) => {
    expect(read([{ externalId: '9001', trackingNumber: 'zr-1', ...rest }])).toEqual({
      kind: 'accepted',
      id: null,
      trackingNumber: 'zr-1',
    });
  });

  it.each([
    ['General.Validation', 'carrier-refused'],
    ['ParcelErrors.DeliveryPriceNotFound', 'no-delivery-price'],
    ['ParcelStateErrors.NotFound', 'carrier-refused'],
  ])('takes the documented code %s for a no', (code, detail) => {
    expect(read([], [failed(code)])).toEqual({ kind: 'refused', detail });
  });

  it('knows a reference that exists already, which is no refusal', () => {
    expect(read([], [failed(DUPLICATE)])).toEqual({ kind: 'duplicate' });
  });

  it.each(['DatabaseError', 'UnexpectedError', 'Something.New'])('takes %s for unclear', (code) => {
    expect(read([], [failed(code)])).toEqual({ kind: 'unclear' });
  });

  it('takes a parcel that is not named, or named twice, for unclear', () => {
    expect(read([made({ externalId: '9002' })])).toEqual({ kind: 'unclear' });
    expect(read([made(), made()])).toEqual({ kind: 'unclear' });
    expect(read([made()], [failed('General.Validation')])).toEqual({ kind: 'unclear' });
  });
});

describe('the answer as a whole', () => {
  it('has lists of parcels for the documented statuses only', () => {
    const lists = { successes: [], failures: [] };
    for (const status of [200, 207, 400]) expect(bulkAnswerOf(status, lists)).toEqual(lists);
    expect(bulkAnswerOf(403, lists)).toBeNull();
    expect(bulkAnswerOf(200, {})).toBeNull();
  });

  it.each([undefined, null])('may leave the empty list out (%s)', (none) => {
    const [yes, no] = [made(), failed('General.Validation')];
    expect(bulkAnswerOf(200, { successes: [yes], failures: none })).toEqual({ successes: [yes], failures: [] });
    expect(bulkAnswerOf(400, { successes: none, failures: [no] })).toEqual({ successes: [], failures: [no] });
  });

  it("has a code only as the carrier's own problem of that status", () => {
    expect(problemTitleOf(404, { title: 'Parcels.NotFound', status: 404 })).toBe('Parcels.NotFound');
    for (const body of [undefined, {}, { title: 'x', status: 500 }]) expect(problemTitleOf(404, body)).toBeNull();
    expect(problemTitleOf(403, { title: 'x', status: 403 })).toBeNull();
  });
});
