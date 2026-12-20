import { isStoreSwitched } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { CANCEL_REASONS_QUERY_KEY, CUSTOM_STATUSES_QUERY_KEY, ORDER_SETTINGS_QUERY_KEY } from '../constants';
import { errorMessageIdOf, STORE_SWITCHED_MESSAGE_ID } from '../model/api-error';

/** The catalogue id of a failed write: a switched store, or what the order-ops API answered. */
export const failureMessageIdOf = (error: unknown): string =>
  isStoreSwitched(error) ? STORE_SWITCHED_MESSAGE_ID : errorMessageIdOf(error);

interface WriteOptions<Input> {
  readonly write: (input: Input) => Promise<unknown>;
  /** The catalogue id of the toast a done write shows. */
  readonly doneId: string;
  readonly onDone?: () => void;
  /** A dialog shows the refusal under its fields; without it the refusal is a toast. */
  readonly onRefused?: (messageId: string) => void;
  /** Writes that must not overlap share a key, which `useIsMutating` reads. */
  readonly mutationKey?: readonly string[];
}

/** One settings write: on success a toast and a refetch of every settings read, on refusal the server's reason. */
export function useSettingsWrite<Input>({ write, doneId, onDone, onRefused, mutationKey }: WriteOptions<Input>) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey,
    mutationFn: write,
    onSuccess: async () => {
      toast.success(i18n._(doneId));
      for (const queryKey of [CUSTOM_STATUSES_QUERY_KEY, CANCEL_REASONS_QUERY_KEY, ORDER_SETTINGS_QUERY_KEY])
        await queryClient.invalidateQueries({ queryKey });
      onDone?.();
    },
    onError: (error: unknown) => {
      const messageId = failureMessageIdOf(error);
      if (onRefused === undefined) toast.error(i18n._(messageId));
      else onRefused(messageId);
    },
  });
}
