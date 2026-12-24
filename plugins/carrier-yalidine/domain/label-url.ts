/** The address of a label when it is on one of the company's own sites, else null: we would send a request anywhere. */
export function labelUrlOf(label: unknown, hosts: readonly string[]): string | null {
  const url = typeof label === 'string' ? URL.parse(label) : null;
  if (url?.protocol !== 'https:' || !hosts.includes(url.host)) return null;
  return url.username === '' && url.password === '' ? url.href : null;
}
