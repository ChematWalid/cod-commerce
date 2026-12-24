import { describe, expect, it } from 'vitest';
import { eventsOf } from '../../domain/status-events';

const NOW = '2026-12-24T10:00:00.000Z';
const CLOCK = { askedAt: NOW, utcOffset: '+01:00' };
const remark = (over: object = {}) => ({
  reason: 'Le client est absent',
  details: 'rappeler demain',
  station: 'Station synthetique',
  driver: 'Synthetic Driver',
  date: '2026-12-23',
  time: '09:30:00',
  ...over,
});
const read = (entry: unknown) => eventsOf('ECO1', entry, CLOCK);
const notesOf = (activity: unknown) =>
  read({ status: 'en_livraison', activity }).filter(({ note }) => note !== undefined);

describe('eventsOf', () => {
  it('tells the present status as of the moment it was asked for, with the phone of the driver', () => {
    // Act
    const events = read({ status: 'en_livraison', driver_phone: '0555000002', activity: [] });

    // Assert
    expect(events).toEqual([
      {
        trackingNumber: 'ECO1',
        status: 'out-for-delivery',
        rawStatus: 'en livraison',
        occurredAt: NOW,
        eventKey: `current|${NOW}`,
        isCurrent: true,
        driverPhone: '0555000002',
      },
    ]);
  });

  it('tells a remark as a note at Algerian time, never with the name of the driver', () => {
    // Act
    const [, note] = read({ status: 'en_livraison', activity: [remark()] });

    // Assert
    expect(note).toEqual({
      trackingNumber: 'ECO1',
      status: null,
      rawStatus: '',
      occurredAt: '2026-12-23T08:30:00.000Z',
      eventKey: expect.stringMatching(/^note\|2026-12-23 09:30:00\|[0-9a-f]{12}$/) as string,
      note: 'Le client est absent: rappeler demain',
    });
    expect(JSON.stringify(note)).not.toContain('Driver');
  });

  it('keeps the key of a remark when the status moves on, and changes it with the text', () => {
    // Act
    const keys = [
      read({ status: 'en_hub', activity: [remark()] })[1],
      read({ status: 'suspendu', activity: [remark()] })[1],
      read({ status: 'en_hub', activity: [remark({ details: 'autre' })] })[1],
    ].map((event) => event?.eventKey);

    // Assert
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).not.toBe(keys[2]);
  });

  it('says that a cancelled parcel is gone, and gives it no stage', () => {
    // Act
    const [event] = read({ status: 'annule' });

    // Assert
    expect(event).toMatchObject({ status: null, rawStatus: 'annule', isCurrent: true, isGone: true });
  });

  it('keeps an unknown word without a stage', () => {
    // Act
    const [event] = read({ status: 'mot_nouveau' });

    // Assert
    expect(event).toMatchObject({ status: null, rawStatus: 'mot nouveau' });
    expect(event).not.toHaveProperty('isGone');
  });

  it.each(['', 'appeler le bureau', '+', '0'.repeat(21), 555, null])('leaves out %j as a phone', (driver_phone) => {
    // Act
    const [event] = read({ status: 'en_livraison', driver_phone });

    // Assert
    expect(event).toMatchObject({ status: 'out-for-delivery' });
    expect(event).not.toHaveProperty('driverPhone');
  });

  it.each([undefined, null, [], {}, { status: '' }, { status: 7 }, { status: 'x'.repeat(501) }])(
    'reads nothing of the entry %j',
    (entry) => {
      expect(read(entry)).toEqual([]);
    },
  );

  it('drops only the remarks it cannot read', () => {
    // Arrange
    const broken = [
      null,
      remark({ date: '23/12/2026' }),
      remark({ time: '25:61:00' }),
      remark({ date: undefined }),
      remark({ reason: ' ', details: null }),
      remark({ reason: 7 }),
    ];

    // Act
    const notes = notesOf([...broken, remark({ details: '' })]);

    // Assert
    expect(notes.map(({ note }) => note)).toEqual(['Le client est absent']);
    expect(notesOf('no list')).toEqual([]);
  });

  it('makes a remark one safe line of bounded length', () => {
    // Act
    const [first, second] = notesOf([
      remark({ reason: 'a\u0000b\nc\u202E', details: '' }),
      remark({ reason: 'x'.repeat(5_000), time: '09:31:00' }),
    ]);

    // Assert
    expect(first?.note).toBe('a b c');
    expect(second?.note).toHaveLength(200);
  });

  it('keeps the latest 10 remarks, whatever their order', () => {
    // Arrange
    const minutes = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0'));
    const activity = minutes.map((minute) => remark({ time: `09:${minute}:00` })).reverse();

    // Act
    const notes = notesOf(activity);

    // Assert
    expect(notes).toHaveLength(10);
    expect(notes[0]?.occurredAt).toBe('2026-12-23T08:50:00.000Z');
    expect(notes.at(-1)?.occurredAt).toBe('2026-12-23T08:59:00.000Z');
  });
});
