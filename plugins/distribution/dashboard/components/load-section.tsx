import { useLingui } from '@lingui/react';
import { PageBlock } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { useSummary } from '../hooks/use-summary';
import { isForbidden } from '../model/errors';
import { MemberLoad } from './member-load';
import { LoadError, LoadingRows, Note } from './states';

function Body({ summary }: { readonly summary: ReturnType<typeof useSummary> }): ReactNode {
  if (summary.isSuccess) return <MemberLoad summary={summary.data} />;
  if (!summary.isError) return <LoadingRows />;
  if (isForbidden(summary.error)) return <Note messageId="distribution.load-forbidden" />;
  return <LoadError error={summary.error} onRetry={() => void summary.refetch()} />;
}

/** The team's load, or why it is not shown: loading, a 403 note, or an error with a retry. */
export function LoadSection({ summary }: { readonly summary: ReturnType<typeof useSummary> }): ReactNode {
  const { i18n } = useLingui();
  return (
    <PageBlock
      column="main"
      blockId="distribution-load"
      title={i18n._('distribution.load-title')}
      description={i18n._('distribution.load-description')}
    >
      <Body summary={summary} />
    </PageBlock>
  );
}
