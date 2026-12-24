import { describe, expect, it } from 'vitest';
import { redactedBody, sectionOf } from '../browser/exchange/transcript';

describe('the transcripts of the returns evidence', () => {
  it('writes no cookie, store token or other credential, and drops the headers nobody asked for', () => {
    const section = sectionOf('A call', {
      method: 'POST',
      url: 'http://localhost/orders/returns/process',
      requestHeaders: { Cookie: 'session=abc123', 'vendure-token': 'tok456', 'user-agent': 'agent789' },
      requestBody: '{"ids":["1"],"authToken":"tok000"}',
      status: 200,
      responseHeaders: { 'set-cookie': 'session=def456', 'content-type': 'application/json' },
      responseBody: '{"session":{"id":"ghi789"},"done":true}',
    });

    expect(section).not.toMatch(/abc123|tok456|agent789|tok000|def456|ghi789/);
    expect(section).toContain('cookie: [REDACTED]');
    expect(section).toContain('set-cookie: [REDACTED]');
    expect(section).toContain('vendure-token: [REDACTED]');
    expect(section).toContain('"done": true');
  });

  it('withholds a body it cannot read', () => {
    expect(redactedBody('token=abc123')).not.toContain('abc123');
    expect(redactedBody('')).toBe('');
  });
});
