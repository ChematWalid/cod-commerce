import type { ReactNode } from 'react';
import type { WorkedOut } from '../hooks/use-worked-out';
import { Problem } from './atoms';
import { LoadError } from './list-states';
import { UnknownEnds } from './unknown-ends';

interface WorkedOutFailureProps {
  readonly worked: Pick<WorkedOut, 'failure' | 'held' | 'retry'>;
  readonly onLeaveOut: (ids: readonly string[]) => void;
}

export function WorkedOutFailure({ worked, onLeaveOut }: WorkedOutFailureProps): ReactNode {
  const { failure, held, retry } = worked;
  const { pages, isReady } = held;
  if (!isReady && pages.isError) return <LoadError error={pages.error} onRetry={() => void pages.refetch()} />;
  if (failure === null) return null;
  if (failure.of === 'figures') return <LoadError error={failure.error} onRetry={retry} />;
  return (
    <>
      <Problem error={failure.error} />
      <UnknownEnds error={failure.error} onLeaveOut={onLeaveOut} />
    </>
  );
}
