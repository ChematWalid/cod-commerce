import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MOVE_CONFLICT_CODE,
  PARCEL_ACTION_ERROR_CODES,
  type ParcelEndView,
  type ParcelHistoryEntry,
  TRACKING_ACTION_CODES,
  TRACKING_ERROR_CODES,
  TRACKING_STATUSES,
  TRACKING_VIEW_STATUSES,
  type TrackingStatus,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  askKeptLabelIdOf,
  cashLabelIdOf,
  correctsEndFirst,
  durationOf,
  isTakenBack,
  mergeResults,
  stepOf,
  STEPS,
  stepsOf,
} from '../../dashboard/model/parcel-view';
import {
  codeMessageIdOf,
  errorMessageIdOf,
  mayHaveSaved,
  GENERIC_ERROR_ID,
  SHOWN_CODES,
  TrackingApiError,
} from '../../dashboard/model/errors';
import { STATUS_STYLES, VIEW_LABEL_IDS } from '../../dashboard/model/statuses';

const catalogue = (plugin: string, language: string): Map<string, string> => {
  const po = readFileSync(join(__dirname, `../../../${plugin}/dashboard/i18n/${language}.po`), 'utf8');
  return new Map([...po.matchAll(/msgid "(.+)"\nmsgstr "(.*)"/g)].map((found) => [found[1] ?? '', found[2] ?? '']));
};

describe('the cash beside the total', () => {
  it.each([
    ['nothing when it is the total', 'delivered', 5_000, null],
    ['what was collected once the parcel ended', 'delivered', 2_500, 'tracking.cash-collected'],
    ['0 for a parcel that came back', 'returned', 0, 'tracking.cash-collected'],
    ['what an exchange still collects', 'in-transit', 1_500, 'tracking.cash-to-collect'],
  ] as const)('says %s', (_case, trackingStatus, total, labelId) => {
    expect(cashLabelIdOf({ trackingStatus, total, orderTotal: 5_000 })).toBe(labelId);
  });
});

describe('the parcel drawer', () => {
  it('asks what was kept of a delivered parcel, and only the cash of one that came back', () => {
    expect(askKeptLabelIdOf({ trackingStatus: 'delivered' })).toBe('tracking.ask-kept');
    expect(askKeptLabelIdOf({ trackingStatus: 'returned' })).toBe('tracking.ask-paid');
  });

  it('puts correcting the end first when the carrier said "partly" and then ended the parcel as returned', () => {
    const correctable = { correction: 'with-reason' } as ParcelEndView;
    const returned = { trackingStatus: 'returned', saysPartlyAccepted: true, end: correctable } as const;

    expect(correctsEndFirst(returned)).toBe(true);
    expect(correctsEndFirst({ ...returned, saysPartlyAccepted: false })).toBe(false);
    expect(correctsEndFirst({ ...returned, trackingStatus: 'delivered' })).toBe(false);
    expect(correctsEndFirst({ ...returned, end: { ...correctable, correction: null } })).toBe(false);
  });

  it('places every status on the stepper', () => {
    for (const status of TRACKING_STATUSES) expect(STEPS[stepOf(status)], status).toBeDefined();
    expect(stepOf('awaiting-validation')).toBe(0);
    expect(stepOf('in-desk')).toBe(1);
    expect(stepOf('out-for-delivery')).toBe(2);
    expect(stepOf('delivered')).toBe(3);
  });

  const way = (trackingStatus: TrackingStatus | null, stageBefore?: TrackingStatus, heard: TrackingStatus[] = []) => ({
    trackingStatus,
    end: stageBefore === undefined ? null : ({ stageBefore } as ParcelEndView),
    history: heard.map((status) => ({ status }) as ParcelHistoryEntry),
  });
  const shown = (...args: Parameters<typeof way>) =>
    stepsOf(way(...args)).map(({ labelId, tone, isSkipped }) => [labelId.slice(9), tone, isSkipped]);

  it('ends a lost parcel as lost, and fills no step it never reached', () => {
    expect(shown('lost', 'in-transit', ['in-transit', 'lost'])).toEqual([
      ['step-awaiting-validation', 'teal', false],
      ['step-in-transit', 'teal', false],
      ['step-out-for-delivery', null, true],
      ['status-lost', 'red', false],
    ]);
  });

  it('keeps the step a returned parcel had reached before it turned back', () => {
    expect(shown('returned', 'returning', ['out-for-delivery', 'returning', 'returned'])).toEqual([
      ['step-awaiting-validation', 'teal', false],
      ['step-in-transit', 'teal', false],
      ['step-out-for-delivery', 'teal', false],
      ['status-returned', 'orange', false],
    ]);
  });

  it('changes only the last step when it is not known how far the parcel had come', () => {
    expect(shown('returned').map(([, tone]) => tone)).toEqual(['teal', 'teal', 'teal', 'orange']);
  });

  it('ends a delivered parcel in success, and a parcel on its way at its step', () => {
    expect(shown('delivered', 'out-for-delivery').at(-1)).toEqual(['step-delivered', 'teal', false]);
    expect(shown('in-desk').map(([, tone]) => tone)).toEqual(['teal', 'teal', null, null]);
    expect(stepsOf(way('lost', 'to-desk')).map(({ isCurrent }) => isCurrent)).toEqual([false, false, false, true]);
    expect(shown(null)).toEqual([]);
  });

  it('splits a duration into its two largest units', () => {
    expect(durationOf(90_061)).toEqual({ unit: 'days', days: 1, hours: 1 });
    expect(durationOf(3_660)).toEqual({ unit: 'hours', hours: 1, minutes: 1 });
    expect(durationOf(59)).toEqual({ unit: 'minutes', minutes: 0 });
  });

  it('takes the polled answer of each order over the one the request gave', () => {
    const posted = [
      { id: '1', status: 'open' as const },
      { id: '2', status: 'failed' as const, code: 'tracking.parcel-busy' },
    ];

    expect(mergeResults(posted, [{ id: '1', status: 'done' }])).toEqual([{ id: '1', status: 'done' }, posted[1]]);
  });
});

describe('a parcel taken back', () => {
  it('is one whose undispatch is done, not refused, still open, or another request', () => {
    const run = (kind: 'undispatch' | 'refresh', status: 'open' | 'done' | 'refused') => ({
      kind,
      results: [{ id: '1', status }],
    });

    expect(isTakenBack(run('undispatch', 'done'), '1')).toBe(true);
    expect(isTakenBack(run('undispatch', 'done'), '2')).toBe(false);
    expect(isTakenBack(run('undispatch', 'refused'), '1')).toBe(false);
    expect(isTakenBack(run('undispatch', 'open'), '1')).toBe(false);
    expect(isTakenBack(run('refresh', 'done'), '1')).toBe(false);
    expect(isTakenBack(null, '1')).toBe(false);
  });
});

describe('the words of the tracking page', () => {
  it('has a sentence for every code the server can give for one order', () => {
    const codes = [
      ...Object.values(TRACKING_ERROR_CODES),
      ...Object.values(TRACKING_ACTION_CODES),
      ...Object.values(PARCEL_ACTION_ERROR_CODES),
      MOVE_CONFLICT_CODE,
    ];

    expect([...SHOWN_CODES].sort()).toEqual([...codes].sort());
    expect(codeMessageIdOf('tracking.parcel-busy')).not.toBe(GENERIC_ERROR_ID);
    expect(codeMessageIdOf('something.else')).toBe(GENERIC_ERROR_ID);
  });

  it('says that the hourly label budget is spent, in both languages, unlike too many files in the making', () => {
    const spent = errorMessageIdOf(new TrackingApiError(429, undefined));

    expect(spent).toBe('tracking.error-label-budget');
    for (const language of ['ar', 'en']) expect(catalogue('tracking', language).get(spent), language).toBeTruthy();
    expect(errorMessageIdOf(new TrackingApiError(429, TRACKING_ERROR_CODES.LABELS_BUSY))).toBe(
      'tracking.code-labels-busy',
    );
    expect(errorMessageIdOf(new TrackingApiError(500, undefined))).toBe(GENERIC_ERROR_ID);
  });

  it('names every view', () => {
    expect(Object.keys(VIEW_LABEL_IDS)).toEqual(Object.keys(TRACKING_VIEW_STATUSES));
  });

  it.each(['ar', 'en'])(
    'gives the undispatch dialog two buttons that cannot be taken for each other (%s)',
    (language) => {
      const words = catalogue('tracking', language);
      const [confirm, back] = [words.get('tracking.undispatch-confirm'), words.get('tracking.go-back')];

      expect(back).toBeTruthy();
      expect(confirm).not.toContain(back);
    },
  );

  it.each(['ar', 'en'])('words every status in %s as the shipment card does (issue 625)', (language) => {
    const ours = catalogue('tracking', language);
    const card = catalogue('carriers', language);

    for (const status of TRACKING_STATUSES) {
      expect(ours.get(STATUS_STYLES[status].labelId), status).toBe(card.get(`carriers.tracking-${status}`));
    }
  });
});

describe('a write without an answer', () => {
  const noAnswer = Object.assign(new Error('timed out'), { name: 'TimeoutError' });

  it('says the outcome is unknown and lets the dialog go', () => {
    expect(errorMessageIdOf(noAnswer)).toBe('tracking.error-unknown-outcome');
    expect(mayHaveSaved(noAnswer)).toBe(true);
  });

  it('keeps the dialog on a refusal', () => {
    expect(mayHaveSaved(new TrackingApiError(409, undefined))).toBe(false);
    expect(mayHaveSaved(null)).toBe(true);
  });
});
