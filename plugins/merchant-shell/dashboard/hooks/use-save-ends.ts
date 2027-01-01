import { toast } from '@vendure/dashboard';
import { useIsShown } from './use-is-shown';

interface SaveEnds<A> {
  readonly savedText: string;
  readonly errorTextOf: (error: Error) => string;
  readonly onSaved: (answer: A) => void;
  readonly onRefused?: ((error: Error) => void) | undefined;
}

/** How a dialog's save ends: a refusal stays with the dialog, or is a toast once the dialog is gone. */
export function useSaveEnds<A>({ savedText, errorTextOf, onSaved, onRefused }: SaveEnds<A>) {
  const isShown = useIsShown();
  return {
    onSuccess: (answer: A): void => {
      toast.success(savedText);
      if (isShown.current) onSaved(answer);
    },
    onError: (error: Error): void => {
      if (isShown.current) onRefused?.(error);
      else toast.error(errorTextOf(error));
    },
  };
}
