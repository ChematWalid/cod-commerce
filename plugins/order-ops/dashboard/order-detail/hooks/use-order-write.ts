import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { failureMessageIdOf } from '../../hooks/use-settings-write';
import { ORDER_QUERY_KEYS } from '../constants';
import { freshTotalOf } from '../model/upsell';

interface OrderWriteOptions<Input, Answer> {
  readonly write: (input: Input) => Promise<Answer>;
  /** The catalogue id of the toast a done write shows. */
  readonly doneId: string;
  readonly onDone?: () => void;
  /** A dialog shows the refusal under its fields; without it the refusal is a toast. */
  readonly onRefused?: (messageId: string, error: unknown) => void;
}

/**
 * One write on an order: on success a toast and a refetch of every read of the order, on refusal the server's reason
 * (and a refetch when the refusal says the total on screen is stale).
 */
export function useOrderWrite<Input = void, Answer = unknown>({
  write,
  doneId,
  onDone,
  onRefused,
}: OrderWriteOptions<Input, Answer>) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const refetch = () => Promise.all(ORDER_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      toast.success(i18n._(doneId));
      await refetch();
      onDone?.();
    },
    onError: (error: unknown) => {
      if (freshTotalOf(error) !== null) void refetch();
      const messageId = failureMessageIdOf(error);
      if (onRefused === undefined) toast.error(i18n._(messageId));
      else onRefused(messageId, error);
    },
  });
}
