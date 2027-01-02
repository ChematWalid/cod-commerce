import { createListParts, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { errorWordsOf, isForbidden } from '../model/errors';

export const { LoadError, Loaded, PagedList, ShowMore } = createListParts({
  ...{ loadingId: 'finance.loading', retryId: 'finance.retry', moreId: 'finance.show-more' },
  errorIdOf: (error) => errorWordsOf(error).id,
  mayRetry: (error) => !isForbidden(error),
});

interface NothingHereProps {
  readonly titleId: string;
  readonly onClear?: () => void;
}

export function NothingHere({ titleId, onClear }: NothingHereProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-3 py-4">
      <p className="text-sm">{i18n._(titleId)}</p>
      {onClear !== undefined && (
        <TapButton variant="outline" onClick={onClear}>
          {i18n._('finance.clear-filters')}
        </TapButton>
      )}
    </div>
  );
}
