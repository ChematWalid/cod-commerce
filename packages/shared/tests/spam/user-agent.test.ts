import { describe, expect, it } from 'vitest';
import { deviceOfUserAgent } from '../../src/spam';

const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID_FACEBOOK =
  'Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.27.68;]';
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ' +
  'Instagram 350.0.0.21.105 (iPhone14,5; iOS 17_6; ar_DZ)';
const IPHONE_MESSENGER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ' +
  '[FBAN/MessengerForiOS;FBAV/480.0.0.40.105]';
const ANDROID_TIKTOK =
  'Mozilla/5.0 (Linux; Android 13; 23028RA60L) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile ' +
  'Safari/537.36 musical_ly_2023508030 BytedanceWebview/d8a21c6';
const IPAD_SAFARI =
  'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 ' +
  'Mobile/15E148 Safari/604.1';
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36';
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:133.0) Gecko/20100101 Firefox/133.0';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 ' +
  'Safari/537.36 Edg/131.0.0.0';

describe('deviceOfUserAgent (D4502)', () => {
  it.each([
    [WINDOWS_CHROME, { os: 'Windows', browser: 'Chrome', inApp: 'browser', deviceType: 'desktop' }],
    [WINDOWS_EDGE, { os: 'Windows', browser: 'Edge', inApp: 'browser', deviceType: 'desktop' }],
    [ANDROID_FACEBOOK, { os: 'Android', browser: 'Chrome', inApp: 'facebook', deviceType: 'mobile' }],
    [IPHONE_INSTAGRAM, { os: 'iOS', browser: 'other', inApp: 'instagram', deviceType: 'mobile' }],
    [IPHONE_MESSENGER, { os: 'iOS', browser: 'other', inApp: 'messenger', deviceType: 'mobile' }],
    [ANDROID_TIKTOK, { os: 'Android', browser: 'Chrome', inApp: 'tiktok', deviceType: 'mobile' }],
    [IPAD_SAFARI, { os: 'iOS', browser: 'Safari', inApp: 'browser', deviceType: 'tablet' }],
    [ANDROID_WEBVIEW, { os: 'Android', browser: 'Chrome', inApp: 'other_app', deviceType: 'mobile' }],
    [MAC_FIREFOX, { os: 'macOS', browser: 'Firefox', inApp: 'browser', deviceType: 'desktop' }],
  ])('reads %s', (userAgent, device) => {
    expect(deviceOfUserAgent(userAgent)).toEqual(device);
  });

  it('reads a missing or unknown user agent as an unknown desktop browser', () => {
    const unknown = { os: 'other', browser: 'other', inApp: 'browser', deviceType: 'desktop' };
    expect(deviceOfUserAgent(undefined)).toEqual(unknown);
    expect(deviceOfUserAgent('curl/8.10.1')).toEqual(unknown);
  });
});
