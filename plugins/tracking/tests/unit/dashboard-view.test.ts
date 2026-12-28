import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MOVE_CONFLICT_CODE,
  PARCEL_ACTION_ERROR_CODES,
  TRACKING_ACTION_CODES,
  TRACKING_ERROR_CODES,
  TRACKING_STATUSES,
  TRACKING_VIEW_STATUSES,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { durationOf, isTakenBack, mergeResults, stepOf, STEPS } from '../../dashboard/model/parcel-view';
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

describe('the parcel drawer', () => {
  it('places every status on the stepper', () => {
    for (const status of TRACKING_STATUSES) expect(STEPS[stepOf(status)], status).toBeDefined();
    expect(stepOf('awaiting-validation')).toBe(0);
    expect(stepOf('in-desk')).toBe(1);
    expect(stepOf('out-for-delivery')).toBe(2);
    expect(stepOf('delivered')).toBe(3);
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
