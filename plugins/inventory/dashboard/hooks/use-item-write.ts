import { type StoreScope, useSaveEnds } from '@cod/plugin-merchant-shell/shell-api';
import type { Write } from '../api';
import { useInventoryWrite } from '../queries';
import { useWords } from './use-words';

export function useItemWrite(
  scope: StoreScope | null,
  savedId: string,
  onSaved: () => void,
  onRefused?: (error: Error) => void,
) {
  const { say, sayError } = useWords();
  const ends = useSaveEnds({ savedText: say({ id: savedId }), errorTextOf: sayError, onSaved, onRefused });
  const write = useInventoryWrite(scope, {
    onSuccess: () => {
      ends.onSuccess(undefined);
    },
    onError: ends.onError,
  });
  const save = (change: Write): void => {
    if (!write.isPending) write.mutate(change);
  };
  return { save, isSaving: write.isPending, error: write.error };
}
