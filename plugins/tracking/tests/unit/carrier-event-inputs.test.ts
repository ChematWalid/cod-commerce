import type { ParcelStatusEvent } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { carrierInputsOf, undatedIn } from '../../application/carrier-event-inputs';

const event = (over: Partial<ParcelStatusEvent> = {}): ParcelStatusEvent => ({
  trackingNumber: 'T-1',
  status: 'in-transit',
  rawStatus: 'vers_wilaya',
  occurredAt: '2026-12-20T10:00:00.000Z',
  eventKey: 'carrier-key',
  ...over,
});

describe('a carrier event as it is applied', () => {
  it('keeps the key of a dated event', () => {
    expect(carrierInputsOf('5', [event()])).toEqual([
      {
        parcelId: '5',
        eventKey: 'carrier-key',
        occurredAt: new Date('2026-12-20T10:00:00.000Z'),
        status: 'in-transit',
        rawStatus: 'vers_wilaya',
        source: 'carrier',
      },
    ]);
  });

  it('gives a present status a key of its moment, so the same word after another one is a new event', () => {
    const keys = ['2026-12-20T10:00:00.000Z', '2026-12-20T11:00:00.000Z'].map(
      (occurredAt) => carrierInputsOf('5', [event({ isCurrent: true, occurredAt })])[0],
    );

    expect(keys[0]).toMatchObject({ isCurrent: true, eventKey: 'current|2026-12-20T10:00:00.000Z|vers_wilaya' });
    expect(keys[1]?.eventKey).not.toBe(keys[0]?.eventKey);
  });

  it('hands on a remark without a word, and drops an event that has neither', () => {
    const remark = event({ status: null, rawStatus: '', note: 'Client absent' });
    const unknown = event({ status: null, rawStatus: '', isGone: true });

    const inputs = carrierInputsOf('5', [remark, unknown]);

    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ status: null, rawStatus: null, note: 'Client absent' });
  });

  it('hands on a stage told without a word', () => {
    const inputs = carrierInputsOf('5', [event({ status: 'delivered', rawStatus: '' })]);

    expect(inputs[0]).toMatchObject({ status: 'delivered', rawStatus: null });
  });

  it('counts only events without a readable time as undated', () => {
    const events = [event(), event({ occurredAt: 'yesterday' }), event({ status: null, rawStatus: '', isGone: true })];

    expect(undatedIn(events)).toBe(1);
    expect(carrierInputsOf('5', events)).toHaveLength(1);
  });
});
