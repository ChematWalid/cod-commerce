import { INTERNAL_AUTH_HEADERS, parseInternalKeys, type InternalSigningKey } from '@cod/shared/internal-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StorefrontExpectation, StorefrontIsolationCase } from '../isolation/cases/storefront-types';
import { signedHeaders } from '../e2e/support/signed-request';
import { runStorefrontMatrix, storefrontFailuresOf, storefrontHeadersOf } from '../isolation/storefront-run';
import { holdingsOf } from './p3-isolation-fixtures';

const KEY = parseInternalKeys('k1:synthetic-p3-matrix-unit-secret-0000000000')[0] as InternalSigningKey;
const pair = { attacker: holdingsOf('A'), victim: holdingsOf('B') };

describe('storefrontHeadersOf', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('signs the JSON body and the method of a POST, and declares it JSON', () => {
    // Arrange
    vi.useFakeTimers({ now: new Date('2026-11-28T10:00:00Z') });
    const body = { lines: [{ variantId: '12', quantity: 1 }] };

    // Act
    const headers = storefrontHeadersOf(KEY, {
      path: '/store/cart-quote',
      method: 'POST',
      body,
      signing: { kind: 'signed', storeId: '1' },
    });

    // Assert
    const expected = signedHeaders(
      KEY,
      { method: 'POST', path: '/store/cart-quote', body: JSON.stringify(body) },
      { storeId: '1' },
    );
    expect(headers).toEqual({ ...expected, 'content-type': 'application/json' });
  });

  it('sends only the x-store-id of an unsigned call', () => {
    // Act
    const headers = storefrontHeadersOf(KEY, {
      path: '/store/products',
      signing: { kind: 'unsigned', storeHeader: '9' },
    });

    // Assert
    expect(headers).toEqual({ [INTERNAL_AUTH_HEADERS.storeId]: '9' });
  });

  it('replaces the signed store header with the one sent beside it', () => {
    // Act
    const headers = storefrontHeadersOf(KEY, {
      path: '/store/products',
      signing: { kind: 'signed', storeId: '1', storeHeader: '2' },
    });

    // Assert
    expect(headers[INTERNAL_AUTH_HEADERS.storeId]).toBe('2');
    expect(headers[INTERNAL_AUTH_HEADERS.signature]).toBeDefined();
  });
});

describe('storefrontFailuresOf', () => {
  it('fails a refusal that answers 200 or carries a body', () => {
    // Act
    const failures = storefrontFailuresOf({ kind: 'refused' }, pair, { status: 200, body: 'x' });

    // Assert
    expect(failures).toEqual(['status 200, expected 404', 'a refusal carried a body']);
  });

  it("fails an answer that misses the caller's own data or holds the victim's", () => {
    // Arrange
    const expectation = { kind: 'answers', shows: () => ['Product A'], hides: () => ['Product B'] } as const;

    // Act
    const failures = storefrontFailuresOf(expectation, pair, { status: 200, body: '{"name":"Product B"}' });

    // Assert
    expect(failures).toEqual(['missing its own "Product A"', 'leaked "Product B"']);
  });
});

describe('storefrontFailuresOf a matched answer', () => {
  const expectation: StorefrontExpectation = {
    kind: 'matches',
    control: () => ({ path: '/store/cart-quote', signing: { kind: 'unsigned' } }),
    echoes: () => [['22', '999']],
  };

  it('passes an answer equal to its control once the echoed id is swapped back', () => {
    // Act
    const failures = storefrontFailuresOf(
      expectation,
      pair,
      { status: 200, body: '{"ids":["22"]}' },
      { status: 200, body: '{"ids":["999"]}' },
    );

    // Assert
    expect(failures).toEqual([]);
  });

  it('fails an answer that differs from its control, or a control that is not 200', () => {
    // Act
    const differs = storefrontFailuresOf(
      expectation,
      pair,
      { status: 200, body: '{"price":10}' },
      {
        status: 200,
        body: '{"price":0}',
      },
    );
    const refused = storefrontFailuresOf(expectation, pair, { status: 404, body: '' }, { status: 404, body: '' });
    const missing = storefrontFailuresOf(expectation, pair, { status: 200, body: '{}' });

    // Assert
    expect(differs).toEqual(['answered other than the unknown-id control']);
    expect(refused).toEqual(['status 404, expected 200', 'control status 404, expected 200']);
    expect(missing).toEqual(['no control answer']);
  });

  it('holds the answer and its control to the status the expectation names', () => {
    // Arrange
    const conflict: StorefrontExpectation = { ...expectation, status: 409 };

    // Act
    const equal = storefrontFailuresOf(
      conflict,
      pair,
      { status: 409, body: '{"ids":["22"]}' },
      { status: 409, body: '{"ids":["999"]}' },
    );
    const ok = storefrontFailuresOf(conflict, pair, { status: 200, body: '{}' }, { status: 200, body: '{}' });

    // Assert
    expect(equal).toEqual([]);
    expect(ok).toEqual(['status 200, expected 409', 'control status 200, expected 409']);
  });
});

describe('storefrontFailuresOf an answer with a named status', () => {
  it('passes the named status and fails a 200 in its place', () => {
    // Arrange
    const expectation = { kind: 'answers', status: 409, shows: () => ['Product A'], hides: () => [] } as const;

    // Act
    const conflict = storefrontFailuresOf(expectation, pair, { status: 409, body: '{"name":"Product A"}' });
    const ok = storefrontFailuresOf(expectation, pair, { status: 200, body: '{"name":"Product A"}' });

    // Assert
    expect(conflict).toEqual([]);
    expect(ok).toEqual(['status 200, expected 409']);
  });
});

describe('runStorefrontMatrix', () => {
  it('sends the control after the call and leaves its guard runs out of the count', async () => {
    // Arrange
    const testCase: StorefrontIsolationCase = {
      id: 'probe',
      endpoint: 'POST /store/cart-quote',
      title: 'probe',
      call: () => ({ path: '/store/cart-quote', method: 'POST', body: { id: 'x' }, signing: { kind: 'signed' } }),
      expect: {
        kind: 'matches',
        control: () => ({ path: '/store/cart-quote', method: 'POST', body: { id: 'y' }, signing: { kind: 'signed' } }),
      },
      reachesGuard: true,
    };
    let calls = 0;
    const sent: unknown[] = [];
    const runner = {
      send: (call: { body?: unknown }) => {
        calls += 1;
        sent.push(call.body);
        return Promise.resolve({ status: 200, body: '{}', headers: {} });
      },
      guardCalls: () => calls,
    };

    // Act
    const outcomes = await runStorefrontMatrix(runner, [testCase], { A: holdingsOf('A'), B: holdingsOf('B') });

    // Assert
    expect(sent).toEqual([{ id: 'x' }, { id: 'y' }, { id: 'x' }, { id: 'y' }]);
    expect(outcomes.map((outcome) => [outcome.guardCalls, outcome.failures])).toEqual([
      [1, []],
      [1, []],
    ]);
  });

  it('fails a cell whose call reached the store guard although it must not, in both directions', async () => {
    // Arrange
    const testCase: StorefrontIsolationCase = {
      id: 'probe',
      endpoint: 'GET /store/products',
      title: 'probe',
      call: () => ({ path: '/store/products', signing: { kind: 'unsigned' } }),
      expect: { kind: 'refused' },
      reachesGuard: false,
    };
    let calls = 0;
    const runner = {
      send: () => {
        calls += 1;
        return Promise.resolve({ status: 404, body: '', headers: {} });
      },
      guardCalls: () => calls,
    };

    // Act
    const outcomes = await runStorefrontMatrix(runner, [testCase], { A: holdingsOf('A'), B: holdingsOf('B') });

    // Assert
    expect(outcomes.map((outcome) => [outcome.attacker, outcome.failures])).toEqual([
      ['A', ['store guard ran 1 times']],
      ['B', ['store guard ran 1 times']],
    ]);
  });
});
