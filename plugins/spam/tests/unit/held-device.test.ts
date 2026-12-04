import { describe, expect, it } from 'vitest';
import { heldDeviceOf } from '../../domain/held-device';

const COUNTS = { submissions24h: 3, phones24h: 2, wilayas24h: 1 };
const DEVICE_ID = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';

describe('the device a submit came from', () => {
  it('reads a Facebook in-app browser on an Android phone, keyed by the client device id (D4516)', () => {
    // Arrange
    const userAgent =
      'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]';

    // Act
    const device = heldDeviceOf({ deviceId: DEVICE_ID, userAgent }, COUNTS);

    // Assert
    expect(device).toEqual({
      os: 'Android',
      browser: 'Chrome',
      inApp: 'facebook',
      deviceType: 'mobile',
      key: DEVICE_ID,
      ...COUNTS,
    });
  });

  it('reads a submit without a user agent as the table fallback', () => {
    // Act
    const device = heldDeviceOf({ deviceId: DEVICE_ID }, COUNTS);

    // Assert
    expect(device).toEqual({
      os: 'other',
      browser: 'other',
      inApp: 'browser',
      deviceType: 'desktop',
      key: DEVICE_ID,
      ...COUNTS,
    });
  });
});
