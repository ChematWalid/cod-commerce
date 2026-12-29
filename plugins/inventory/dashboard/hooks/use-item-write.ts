import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { toast } from '@vendure/dashboard';
import type { Write } from '../api';
import { useInventoryWrite } from '../queries';
import { useIsShown } from './use-is-shown';
import { useWords } from './use-words';

export function useItemWrite(scope: StoreScope | null, savedId: string, onSaved: () => void) {
  const { say, sayError } = useWords();
  const isShown = useIsShown();
  const write = useInventoryWrite(scope, {
    onSuccess: () => {
      toast.success(say({ id: savedId }));
      if (isShown.current) onSaved();
    },
    onError: (error) => {
      if (!isShown.current) toast.error(sayError(error));
    },
  });
  const save = (change: Write): void => {
    if (!write.isPending) write.mutate(change);
  };
  return { save, isSaving: write.isPending, error: write.error };
}
