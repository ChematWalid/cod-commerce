import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { SAVE_TEST_ID } from '../constants';

interface UnsavedBarProps {
  readonly changed: boolean;
  readonly saving: boolean;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}

/**
 * The bar of unsaved changes: sticky at the foot of the page, announced politely when it appears, and only there
 * while something differs from what is saved. The region stays mounted so a screen reader hears the change.
 */
export function UnsavedBar({ changed, saving, onSave, onDiscard }: UnsavedBarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div aria-live="polite" className="sticky bottom-0 z-10">
      {changed && (
        <div className="bg-background flex flex-wrap items-center justify-between gap-3 border-t p-3 shadow-md">
          <p className="text-sm font-medium">{i18n._('distribution.unsaved')}</p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={onDiscard}>
              {i18n._('distribution.discard')}
            </Button>
            <Button type="button" data-testid={SAVE_TEST_ID} disabled={saving} aria-busy={saving} onClick={onSave}>
              {i18n._('distribution.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
