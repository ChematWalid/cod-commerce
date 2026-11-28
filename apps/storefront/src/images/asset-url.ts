/**
 * The asset URL of a storage path under `base`, without a preset. Every segment is encoded, so a path can never add a
 * query or a fragment. Pure, so a client island can build a source from a base the server hands it as a prop.
 */
export function assetUrlOf(path: string, base: string): string {
  return `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
