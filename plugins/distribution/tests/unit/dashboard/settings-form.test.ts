import { DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  type DayForm,
  errorsOf,
  formOfSettings,
  type SettingsForm,
  settingsOfForm,
  withDayClosed,
} from '../../../dashboard/model/settings-form';

const base = formOfSettings(DISTRIBUTION_DEFAULTS);
const withDay = (index: number, day: DayForm): SettingsForm => ({
  ...base,
  days: base.days.map((current, at) => (at === index ? day : current)),
});

describe('settings form', () => {
  it('maps the API shape to the form and back', () => {
    const form = formOfSettings(DISTRIBUTION_DEFAULTS);

    expect(settingsOfForm(form)).toEqual(DISTRIBUTION_DEFAULTS);
    expect(form.reclaimOn).toBe(false);
    expect(form.days[5]).toEqual({ closed: true, ranges: [] });
  });

  it('keeps reclaim off as null and on as the minutes typed', () => {
    const on = { ...base, reclaimOn: true, reclaimMinutes: '30' };

    expect(settingsOfForm(on)?.reclaimMinutes).toBe(30);
    expect(settingsOfForm({ ...on, reclaimOn: false })?.reclaimMinutes).toBeNull();
  });

  it('shows the field error when a range ends before it starts', () => {
    const form = withDay(0, { closed: false, ranges: [{ start: '18:00', end: '09:00' }] });

    expect(errorsOf(form).days[0]?.ranges[0]).toBe('distribution.error-range-order');
    expect(settingsOfForm(form)).toBeNull();
  });

  it('flags overlapping ranges on the later one', () => {
    const form = withDay(1, {
      closed: false,
      ranges: [
        { start: '09:00', end: '12:00' },
        { start: '11:00', end: '14:00' },
      ],
    });

    expect(errorsOf(form).days[1]?.ranges[1]).toBe('distribution.error-range-overlap');
  });

  it('refuses minutes and hops outside the limits', () => {
    const form = { ...base, reclaimOn: true, reclaimMinutes: '2', maxHops: '11' };

    expect(errorsOf(form)).toMatchObject({
      reclaimMinutes: 'distribution.error-minutes',
      maxHops: 'distribution.error-hops',
    });
  });

  it('refuses a reclaim time longer than the working week', () => {
    const allClosed = {
      ...base,
      reclaimOn: true,
      reclaimMinutes: '60',
      days: base.days.map(() => withDayClosed(base.days[0] as DayForm, true)),
    };

    expect(errorsOf(allClosed).reclaimMinutes).toBe('distribution.error-reclaim-exceeds-week');
  });

  it('brings the default range back when a closed day opens', () => {
    const opened = withDayClosed({ closed: true, ranges: [] }, false);

    expect(opened.ranges).toEqual([{ start: '09:00', end: '18:00' }]);
  });

  it('asks an open day with no range for one', () => {
    expect(errorsOf(withDay(2, { closed: false, ranges: [] })).days[2]?.day).toBe('distribution.error-day-empty');
  });
});
