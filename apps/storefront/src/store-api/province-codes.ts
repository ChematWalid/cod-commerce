/** The cached province list is not the api's list of wilayas; thrown so the relay answers 502, never a guess. */
export class ProvinceListShapeError extends Error {
  override readonly name = 'ProvinceListShapeError';

  constructor() {
    super('province list is not an array of provinces with a string code');
  }
}

function codeOf(entry: unknown): string {
  if (typeof entry !== 'object' || entry === null || !('code' in entry)) throw new ProvinceListShapeError();
  const { code } = entry;
  if (typeof code !== 'string') throw new ProvinceListShapeError();
  return code;
}

/**
 * The wilaya codes of a store's province list as P3.S1's `/store/provinces` answers it. The relay answers a by-code
 * read only for these codes, so the cache keys stay the store's real wilayas whatever a caller sends (D3314); which
 * codes exist is the geo data's answer, never a constant.
 *
 * @throws ProvinceListShapeError when the body is not a JSON array of objects with a string `code`
 */
export function provinceCodesOf(body: string): ReadonlySet<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new ProvinceListShapeError();
  }
  if (!Array.isArray(parsed)) throw new ProvinceListShapeError();
  return new Set(parsed.map(codeOf));
}
