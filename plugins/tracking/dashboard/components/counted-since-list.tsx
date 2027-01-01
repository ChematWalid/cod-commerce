import { type CountedSince, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

const BUCKET_LABEL_IDS: Readonly<Record<CountedSince['bucket'], string>> = {
  shelf: 'tracking.counted-shelf',
  damaged: 'tracking.counted-damaged',
};

export function CountedSinceList({ counted }: { readonly counted: readonly CountedSince[] }): ReactNode {
  const { i18n } = useLingui();
  if (counted.length === 0) return null;
  return (
    <div className="text-sm" data-testid="tracking-counted-since">
      <p>{i18n._('tracking.counted-since')}</p>
      <ul className="list-disc ps-4">
        {counted.map(({ name, bucket }, index) => (
          <li key={`${bucket}-${String(index)}`} className="[overflow-wrap:anywhere]">
            {i18n._(BUCKET_LABEL_IDS[bucket], { name: isolateName(name) })}
          </li>
        ))}
      </ul>
    </div>
  );
}
