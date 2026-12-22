import { describe, expect, it } from 'vitest';
import { type CarrierField, isPublicHttpsUrl, validateCarrierFields } from '../../src';

const field = (key: string, extra: Partial<CarrierField> = {}): CarrierField => ({
  key,
  label: { ar: key, en: key },
  group: 'config',
  kind: 'text',
  required: false,
  maxLength: 40,
  ...extra,
});

const FORM: readonly CarrierField[] = [
  field('token', { group: 'credential', kind: 'secret', required: true }),
  field('baseUrl', { kind: 'url' }),
  field('wilaya', { kind: 'wilaya' }),
  field('courier', { kind: 'member' }),
  field('code', { pattern: '[A-Z]{3}' }),
];

describe('isPublicHttpsUrl', () => {
  it('accepts https with a public host name', () => {
    expect(isPublicHttpsUrl('https://api.example.dz')).toBe(true);
    expect(isPublicHttpsUrl('https://api.example.dz:8443/v1?x=1')).toBe(true);
  });

  it.each([
    'http://api.example.dz',
    'ftp://api.example.dz',
    'api.example.dz',
    'https://127.0.0.1',
    'https://10.0.0.8/v1',
    'https://2130706433',
    'https://0x7f000001',
    'https://0177.0.0.1',
    'https://127.1',
    'https://[::1]',
    'https://[fd00::1]',
    'https://[::ffff:127.0.0.1]',
    'https://localhost',
    'https://LOCALHOST.',
    'https://app.localhost',
    'https://printer.local',
    'https://db.internal',
    'https://db.internal.',
    'https://intranet',
    'https://user@api.example.dz',
    'https://user:pw@api.example.dz',
    'not a url',
  ])('refuses %s', (url) => {
    expect(isPublicHttpsUrl(url)).toBe(false);
  });
});

describe('validateCarrierFields', () => {
  it('splits trimmed values into credentials and config and drops blank ones', () => {
    const result = validateCarrierFields(FORM, {
      token: ' abc ',
      baseUrl: 'https://api.example.dz',
      wilaya: '16',
      courier: '7301',
      code: '  ',
    });

    expect(result).toEqual({
      ok: true,
      credentials: { token: 'abc' },
      config: { baseUrl: 'https://api.example.dz', wilaya: '16', courier: '7301' },
    });
  });

  it.each(['a\u0000b', 'a\ud800', 'a\nb'])(
    'refuses %j, which the database or a header cannot hold, in any field',
    (value) => {
      expect(validateCarrierFields(FORM, { token: value, code: value })).toEqual({
        ok: false,
        problems: [
          { field: 'token', problem: 'format' },
          { field: 'code', problem: 'format' },
        ],
      });
    },
  );

  it('forgives a line break pasted around a value', () => {
    expect(validateCarrierFields(FORM, { token: 'abc\n' })).toMatchObject({ ok: true, credentials: { token: 'abc' } });
  });

  it('names each bad field and never its value', () => {
    const result = validateCarrierFields(FORM, {
      baseUrl: 'http://leak.example.dz',
      wilaya: '99',
      courier: 'leak',
      code: 'leak',
      extra: 'leak',
    });

    expect(result).toEqual({
      ok: false,
      problems: [
        { field: 'extra', problem: 'unknown' },
        { field: 'token', problem: 'required' },
        { field: 'baseUrl', problem: 'format' },
        { field: 'wilaya', problem: 'format' },
        { field: 'courier', problem: 'format' },
        { field: 'code', problem: 'format' },
      ],
    });
    expect(JSON.stringify(result)).not.toContain('leak');
  });

  it('refuses a value over its length and a pattern that only matches part of it', () => {
    const result = validateCarrierFields(FORM, { token: 'x'.repeat(41), code: 'ABCD' });

    expect(result).toEqual({
      ok: false,
      problems: [
        { field: 'token', problem: 'too_long' },
        { field: 'code', problem: 'format' },
      ],
    });
  });

  it('lets an already stored required value be omitted', () => {
    expect(validateCarrierFields(FORM, {}, new Set(['token']))).toEqual({ ok: true, credentials: {}, config: {} });
  });
});
