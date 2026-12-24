import type { CustomerBlockBody, CustomerBlockView } from '@cod/shared';
import { useState } from 'react';
import { useCustomersWrite } from '../queries';

/** The block flow: the dialog's open state, the write and the summary it answered. */
export function useBlocking(customerId: string) {
  const write = useCustomersWrite();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CustomerBlockView | null>(null);
  const [sent, setSent] = useState<CustomerBlockBody | null>(null);
  const close = (): void => {
    setOpen(false);
    setResult(null);
  };
  const start = (): void => {
    setResult(null);
    setOpen(true);
  };
  const block = (body: CustomerBlockBody): void => {
    setSent(body);
    write.mutate(
      { kind: 'block', id: customerId, body },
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
    // The ban stands already (`created: false`): a new block only cancels what the inline cap left (D4720), with the
    // same cancel reason and note.
    cancelRest: () => {
      if (sent !== null) block({ ...sent, alsoCancelUnshipped: true });
    },
  };
}
