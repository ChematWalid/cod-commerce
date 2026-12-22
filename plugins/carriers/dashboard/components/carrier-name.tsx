import type { ReactNode } from 'react';

// The stock stylesheet sets `direction` on every element of an RTL page; `plaintext` takes the text's own instead.
const OWN_DIRECTION = { unicodeBidi: 'plaintext' } as const;

/** A company or account name kept in its own reading order, such as "48HR 2 Express" on an Arabic screen (D5121). */
export function CarrierName({ children }: { readonly children: string }): ReactNode {
  return <bdi style={OWN_DIRECTION}>{children}</bdi>;
}
