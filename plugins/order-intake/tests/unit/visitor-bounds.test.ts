import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { visitorHitOf } from '../../domain/visitor';
import { clipUtf8 } from '../../domain/visitor-bounds';
import { visitorFieldsOf } from '../../domain/visitor-codec';
import {
  VISITOR_ATTRIBUTION_MAX_BYTES,
  VISITOR_ENTRY_MAX_BYTES,
  VISITOR_PATH_MAX_BYTES,
  VISITOR_REFERRER_MAX_BYTES,
  VISITOR_STREAM_BYTE_BUDGET,
  VISITOR_STREAM_MAX,
} from '../../domain/visitor-constants';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const DEVICE = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const AT = new Date('2026-11-29T10:00:00.000Z');
const EMOJI = '\u{1F600}';
const bytes = (text: string): number => new TextEncoder().encode(text).length;

/** The heaviest body the shared contract lets through: four-byte text at every character limit. */
const worstBody = {
  deviceId: DEVICE,
  path: `/${EMOJI.repeat(255)}`,
  referrer: EMOJI.repeat(200),
  attribution: Object.fromEntries(
    ['utmSource', 'utmMedium', 'utmCampaign', 'utmContent', 'utmTerm', 'referrer', 'adId'].map((key) => [
      key,
      EMOJI.repeat(200),
    ]),
  ),
};

describe('the byte bounds of a page view (#355, #356)', () => {
  it('clips text on a character boundary, never inside one', () => {
    // Act
    const clipped = clipUtf8(`ab${EMOJI}`, 5);

    // Assert
    expect(clipped).toBe('ab');
    expect(clipUtf8('short', 5)).toBe('short');
  });

  it('bounds the heaviest page view the contract accepts, and keeps the hit', () => {
    // Act
    const hit = visitorHitOf('track', SCOPE, worstBody, AT);

    // Assert
    expect(bytes(hit.path)).toBeLessThanOrEqual(VISITOR_PATH_MAX_BYTES);
    expect(hit.path.startsWith(`/${EMOJI}`)).toBe(true);
    expect(bytes(hit.referrer ?? '')).toBeLessThanOrEqual(VISITOR_REFERRER_MAX_BYTES);
    expect(hit.attribution).toBeNull();
    expect(bytes(visitorFieldsOf(hit).join(''))).toBeLessThanOrEqual(VISITOR_ENTRY_MAX_BYTES);
  });

  it('keeps a real attribution, Arabic campaign names included', () => {
    // Arrange
    const attribution = {
      utmSource: 'facebook',
      utmCampaign: 'تخفيضات الشتاء '.repeat(10).trim(),
      adId: '1'.repeat(18),
    };

    // Act
    const hit = visitorHitOf('track', SCOPE, { deviceId: DEVICE, path: '/p/kaftan', attribution }, AT);

    // Assert
    expect(bytes(JSON.stringify(attribution))).toBeLessThanOrEqual(VISITOR_ATTRIBUTION_MAX_BYTES);
    expect(hit.attribution).toEqual(attribution);
    expect(hit.path).toBe('/p/kaftan');
  });

  it('sizes the stream so a full one stays within its Valkey byte budget', () => {
    // Assert
    expect(VISITOR_STREAM_MAX * VISITOR_ENTRY_MAX_BYTES).toBeLessThanOrEqual(VISITOR_STREAM_BYTE_BUDGET);
  });
});
