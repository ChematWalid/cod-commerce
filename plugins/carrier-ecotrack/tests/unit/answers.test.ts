import { describe, expect, it } from 'vitest';
import {
  communeList,
  createAnswer,
  feesAnswer,
  fieldErrorAnswer,
  isLoginRefused,
  ordersPage,
  simpleAnswer,
  statusAnswer,
  tokenAnswer,
  wilayaList,
} from '../../domain/answers';

const commune = (over: object = {}) => ({
  nom: 'Bab Ezzouar',
  wilaya_id: 16,
  code_postal: '1630',
  has_stop_desk: 1,
  is_active: 0,
  ...over,
});
const page = (over: object = {}) => ({ current_page: 1, last_page: 1, total: 0, data: [], ...over });
const manyOf = <T>(count: number, value: T): Record<string, T> =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${String(index)}`, value]));

describe('the token and the simple answers', () => {
  it('keeps what the carrier says of a token, and only the code of a refusal', () => {
    // Act
    const token = tokenAnswer.parse({ success: false, message: 'INVALID_TOKEN' });
    const refusal = simpleAnswer.parse({ success: false, error: 10_001, message: 'Commande non modifiable' });

    // Assert
    expect(token).toEqual({ success: false, message: 'INVALID_TOKEN' });
    expect(refusal).toEqual({ success: false, error: 10_001 });
  });

  it.each([
    [{ success: false, message: 'INVALID_TOKEN' }, true],
    [{ success: false, message: 'TOKEN_NOT_ALLOWED' }, true],
    [{ success: true, message: 'INVALID_TOKEN' }, false],
    [{ success: false, message: 'Commande non modifiable' }, false],
    [{ success: false }, false],
    [null, false],
  ])('reads %j as a refused login: %s', (json, isRefused) => {
    expect(isLoginRefused(json)).toBe(isRefused);
  });

  it('does not take a text for a yes', () => {
    expect(simpleAnswer.safeParse({ success: 'true' }).success).toBe(false);
  });
});

describe('the answers keyed by parcel', () => {
  it('reads the empty array PHP writes for an empty map', () => {
    // Act
    const read = [createAnswer.parse({ results: [] }), statusAnswer.parse({ data: [] })];

    // Assert
    expect(read).toEqual([{ results: {} }, { data: {} }]);
  });

  it('refuses a list with rows, which names no parcel, and more parcels than can be asked for', () => {
    // Act
    const read = [[{ success: true }], manyOf(101, {}), manyOf(100, {})].map(
      (results) => createAnswer.safeParse({ results }).success,
    );

    // Assert
    expect(read).toEqual([false, false, true]);
  });

  it('gives a hostile "__proto__" entry no effect', () => {
    // Act
    const { data } = statusAnswer.parse(JSON.parse('{"data":{"__proto__":{"status":"en_hub"}}}'));

    // Assert
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    expect('status' in data).toBe(false);
  });
});

describe('fieldErrorAnswer', () => {
  it('reads messages by field, and refuses endless ones', () => {
    // Act
    const read = fieldErrorAnswer.parse({ message: 'x', errors: { tracking: ['invalide'] } });
    const endless = [{ tracking: ['x'.repeat(501)] }, { tracking: Array(51).fill('x') }, manyOf(51, ['x'])];

    // Assert
    expect(read).toEqual({ errors: { tracking: ['invalide'] } });
    expect(endless.map((errors) => fieldErrorAnswer.safeParse({ errors }).success)).toEqual([false, false, false]);
  });
});

describe('ordersPage', () => {
  it('reads the rows of a page, with or without a reference', () => {
    // Arrange
    const rows = [
      { tracking: 'ECO1', reference: '9001', status: 'en hub' },
      { tracking: 'ECO2', reference: null, status: 'annule' },
    ];

    // Act
    const read = ordersPage.parse(page({ total: 2, data: rows.map((row) => ({ ...row, client: 'Synthetic' })) }));

    // Assert
    expect(read).toEqual({ current_page: 1, last_page: 1, total: 2, data: rows });
  });

  it.each([
    { data: [{ reference: '9001', status: 'en_hub' }] },
    { data: [{ tracking: 'x'.repeat(101), reference: '9001', status: 'en_hub' }] },
    { data: Array(101).fill({ tracking: 'ECO1', reference: null, status: 'en_hub' }) },
    { data: [{ tracking: 'ECO1', reference: 7301234567890123, status: 'en_hub' }] },
    { last_page: 0 },
    { total: null },
  ])('refuses a page with a part it cannot trust', (over) => {
    expect(ordersPage.safeParse(page(over)).success).toBe(false);
  });
});

describe('the lists of places', () => {
  it('reads an array and an object keyed by index alike', () => {
    // Act
    const read = [communeList.parse([commune()]), communeList.parse({ '3': commune() })];

    // Assert
    const expected = [{ ...commune(), has_stop_desk: true, is_active: false }];
    expect(read).toEqual([expected, expected]);
    expect(wilayaList.parse([])).toEqual([]);
  });

  it('keeps a commune whose postal code cannot be read', () => {
    // Act
    const read = communeList.parse([commune({ code_postal: null }), commune({ code_postal: { a: 1 } })]);

    // Assert
    expect(read.map((row) => row.code_postal)).toEqual([null, null]);
  });

  it.each([true, 1, '1'])('takes %j for yes', (yes) => {
    expect(communeList.parse([commune({ has_stop_desk: yes })])[0]?.has_stop_desk).toBe(true);
  });

  it('refuses a list without end before it reads one entry', () => {
    // Arrange: reading any entry of it throws
    const endless = manyOf(100_000, 0);
    const unread = new Proxy(endless, {
      get: () => {
        throw new Error('an entry was read');
      },
    });

    // Act and assert
    expect(communeList.safeParse(unread).success).toBe(false);
  });

  it('refuses more than 100 communes in either form, and an endless name', () => {
    // Act
    const read = [Array(101).fill(commune()), manyOf(101, commune()), [commune({ nom: 'x'.repeat(501) })]].map(
      (rows) => communeList.safeParse(rows).success,
    );

    // Assert
    expect(read).toEqual([false, false, false]);
  });
});

describe('feesAnswer', () => {
  it('reads each price by itself, whatever its form', () => {
    // Arrange
    const row = { wilaya_id: 16, tarif: '400', tarif_stopdesk: 250 };
    const broken = { wilaya_id: 28, tarif: { toString: 1, valueOf: 1 } };

    // Act
    const { livraison } = feesAnswer.parse({ livraison: [row, broken], pickup: 'ignored' });

    // Assert
    expect(livraison).toEqual([row, { wilaya_id: 28, tarif: Number.NaN, tarif_stopdesk: Number.NaN }]);
  });

  it('refuses more than 100 rows', () => {
    // Arrange
    const row = { wilaya_id: 16, tarif: '400', tarif_stopdesk: '250' };

    // Act and assert
    expect(feesAnswer.safeParse({ livraison: Array(101).fill(row) }).success).toBe(false);
  });
});
