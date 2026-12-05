import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { failureMessageIdOf } from '../../hooks/use-settings-write';
import { ORDER_QUERY_KEYS } from '../constants';

interface OrderWriteOptions<Input> {
  readonly write: (input: Input) => Promise<unknown>;
  /** The catalogue id of the toast a done write shows. */
  readonly doneId: string;
  readonly onDone?: () => void;
  /** A dialog shows the refusal under its fields; without it the refusal is a toast. */
  readonly onRefused?: (messageId: string, error: unknown) => void;
}

/** One write on an order: on success a toast and a refetch of every read of the order, on refusal the server's reason. */
export function useOrderWrite<Input = void>({ write, doneId, onDone, onRefused }: OrderWriteOptions<Input>) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      toast.success(i18n._(doneId));
      await Promise.all(ORDER_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      onDone?.();
    },
    onError: (error: unknown) => {
      const messageId = failureMessageIdOf(error);
      if (onRefused === undefined) toast.error(i18n._(messageId));
      else onRefused(messageId, error);
    },
  });
}
