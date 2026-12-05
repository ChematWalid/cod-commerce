import { useLingui } from '@lingui/react';
import { useBlocker } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RULE_BAR_TEST_ID, RULE_DISCARD_TEST_ID, RULE_SAVE_TEST_ID } from '../constants';

interface UnsavedBarProps {
  readonly changed: boolean;
  readonly saving: boolean;
  /** The id of the form the Save button submits. */
  readonly formId: string;
  readonly onDiscard: () => void;
}

/**
 * The bar of unsaved changes: sticky at the foot of the page, announced politely when it appears, and only there
 * while something differs from what is saved. The region stays mounted so a screen reader hears the change.
 */
export function RuleUnsavedBar(props: UnsavedBarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div aria-live="polite" className="sticky bottom-0 z-10">
      {props.changed && (
        <div
          data-testid={RULE_BAR_TEST_ID}
          className="bg-background flex flex-wrap items-center justify-between gap-3 border-t p-3 shadow-md"
        >
          <p className="text-sm font-medium">{i18n._('spam.rule.unsaved')}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              data-testid={RULE_DISCARD_TEST_ID}
              disabled={props.saving}
              onClick={props.onDiscard}
            >
              {i18n._('spam.rule.discard')}
            </Button>
            <Button
              type="submit"
              form={props.formId}
              data-testid={RULE_SAVE_TEST_ID}
              disabled={props.saving}
              aria-busy={props.saving}
            >
              {i18n._('spam.rule.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Stops a leave while `active`: the browser asks on a reload or a closed tab, and a move inside the dashboard asks
 * in a dialog. `bypass` lets the page's own move after a save through.
 */
export function RuleLeaveGuard(props: { readonly active: boolean; readonly bypass: { current: boolean } }): ReactNode {
  const { i18n } = useLingui();
  const blocker = useBlocker({
    shouldBlockFn: () => props.active && !props.bypass.current,
    enableBeforeUnload: () => props.active && !props.bypass.current,
    withResolver: true,
  });
  return (
    <AlertDialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{i18n._('spam.rule.leave-title')}</AlertDialogTitle>
          <AlertDialogDescription>{i18n._('spam.rule.leave-body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{i18n._('spam.rule.leave-stay')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              blocker.proceed?.();
            }}
          >
            {i18n._('spam.rule.leave-go')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
