import { useLingui } from '@lingui/react';
import { Button, Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';

/** Grey bars standing in for a card's content while it loads; announced as busy. */
export function CardSkeleton({ rows = 3 }: { readonly rows?: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" aria-label={i18n._('order-ops.loading')} className="grid gap-2">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  );
}

/** A card's read failed: what happened, announced, and a retry. */
export function CardError({
  messageId = 'order-ops.error-load',
  onRetry,
}: {
  readonly messageId?: string;
  readonly onRetry: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-destructive text-sm">{i18n._(messageId)}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
        {i18n._('order-ops.retry')}
      </Button>
    </div>
  );
}

/** What a card says when it has nothing to show yet. */
export function CardEmpty({ messageId }: { readonly messageId: string }): ReactNode {
  const { i18n } = useLingui();
  return <p className="text-muted-foreground text-sm text-pretty">{i18n._(messageId)}</p>;
}

/** Shown while the session moves to the order's store, before any read or write goes out. */
export function SwitchingNotice(): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="status" aria-busy="true" className="text-muted-foreground text-sm">
      {i18n._('order-ops.detail-switching')}
    </p>
  );
}
