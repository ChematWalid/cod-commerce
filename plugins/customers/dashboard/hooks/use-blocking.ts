import type { CustomerBlockView, SpamBlockReason } from '@cod/shared';
import { useState } from 'react';
import { useCustomersWrite } from '../queries';

/** The block flow: the dialog's open state, the write and the summary it answered. */
export function useBlocking(customerId: string) {
  const write = useCustomersWrite();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CustomerBlockView | null>(null);
  const [reason, setReason] = useState<SpamBlockReason>('other');
  const close = (): void => {
    setOpen(false);
    setResult(null);
  };
  const start = (): void => {
    setResult(null);
    setOpen(true);
  };
  const block = (picked: SpamBlockReason, alsoCancelUnshipped: boolean): void => {
    setReason(picked);
    write.mutate(
      { kind: 'block', id: customerId, body: { reason: picked, alsoCancelUnshipped } },
      {
        onSuccess: (answer) => {
          setResult(answer as CustomerBlockView);
        },
      },
    );
  };
  return {
    open,
    result,
    pending: write.isPending,
    start,
    close,
    block,
    // The ban stands already (`created: false`): a new block only cancels what the inline cap left (D4720).
    cancelRest: () => {
      block(reason, true);
    },
  };
}
