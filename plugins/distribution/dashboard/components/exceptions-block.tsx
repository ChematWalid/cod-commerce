import { ConfirmDeleteDialog, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type SavedAssignmentRule, DISTRIBUTION_LIMITS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { RULE_NEW_TEST_ID } from '../constants';
import { useRuleActions, useRules } from '../hooks/use-rules';
import { useRuleWords } from '../hooks/use-rule-words';
import { LoadError, LoadingRows } from './states';
import { RuleDialog } from './rule-dialog';
import { RuleList } from './rule-list';
import type { TargetsMembers } from './rule-targets';

interface ExceptionsProps extends TargetsMembers {
  readonly scope: StoreScope | null;
  readonly canEdit: boolean;
}

/** The rule being edited, a new one, or none. */
type Editing = SavedAssignmentRule | 'new' | null;

type Actions = ReturnType<typeof useRuleActions>;

interface LoadedProps extends ExceptionsProps {
  readonly rules: readonly SavedAssignmentRule[];
}

function Header({ props, onNew }: { readonly props: LoadedProps; readonly onNew: () => void }): ReactNode {
  const { i18n } = useLingui();
  const full = props.rules.length >= DISTRIBUTION_LIMITS.rules;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{i18n._('distribution.rules-count', { count: props.rules.length })}</p>
        {props.canEdit && (
          <Button type="button" data-testid={RULE_NEW_TEST_ID} disabled={full} onClick={onNew}>
            {i18n._('distribution.rule-new')}
          </Button>
        )}
      </div>
      {full && (
        <p className="text-muted-foreground text-xs">
          {i18n._('distribution.rules-cap', { max: DISTRIBUTION_LIMITS.rules })}
        </p>
      )}
    </>
  );
}

interface DialogsProps {
  readonly props: LoadedProps;
  readonly actions: Actions;
  readonly dialogs: ReturnType<typeof useDialogs>;
}

function EditDialog({ props, actions, dialogs }: DialogsProps): ReactNode {
  const { editing, setEditing } = dialogs;
  if (editing === null) return null;
  return (
    <RuleDialog
      // A fresh form per rule, so a second edit never starts from the first one's fields.
      key={editing === 'new' ? 'new' : editing.id}
      rule={editing === 'new' ? null : editing}
      members={props.members}
      forbidden={props.forbidden}
      busy={actions.busy}
      onSave={(draft) => {
        actions.save(editing === 'new' ? null : editing, draft, () => {
          setEditing(null);
        });
      }}
      onClose={() => {
        setEditing(null);
      }}
    />
  );
}

function DeleteDialog({ actions, dialogs }: Omit<DialogsProps, 'props'>): ReactNode {
  const { removing, setRemoving } = dialogs;
  return (
    <ConfirmDeleteDialog
      item={removing}
      nameOf={(rule) => rule.name}
      messageIds={{
        title: 'distribution.rule-delete-title',
        body: 'distribution.rule-delete-body',
        cancel: 'distribution.cancel',
        confirm: 'distribution.rule-delete',
      }}
      pending={actions.busy}
      onConfirm={(rule) => {
        actions.remove(rule, () => {
          setRemoving(null);
        });
      }}
      onClose={() => {
        setRemoving(null);
      }}
    />
  );
}

/** Which rule the edit dialog shows (or a new one) and which the delete dialog asks about. */
function useDialogs() {
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<SavedAssignmentRule | null>(null);
  return { editing, setEditing, removing, setRemoving };
}

function Loaded(props: LoadedProps): ReactNode {
  const { i18n } = useLingui();
  const words = useRuleWords();
  const actions = useRuleActions(props.scope, props.rules);
  const dialogs = useDialogs();
  return (
    <div className="grid gap-3" aria-busy={actions.busy}>
      <p role="status" className="sr-only">
        {actions.announcement}
      </p>
      <Header
        props={props}
        onNew={() => {
          dialogs.setEditing('new');
        }}
      />
      {props.rules.length === 0 ? (
        <p className="text-muted-foreground text-sm">{i18n._('distribution.rules-empty')}</p>
      ) : (
        <RuleList
          rules={props.rules}
          members={props.members}
          words={words}
          canEdit={props.canEdit}
          actions={actions}
          onEdit={dialogs.setEditing}
          onDelete={dialogs.setRemoving}
        />
      )}
      <EditDialog props={props} actions={actions} dialogs={dialogs} />
      <DeleteDialog actions={actions} dialogs={dialogs} />
    </div>
  );
}

/** The exceptions: the rules list with New, edit, switch, move and delete, and its loading, empty and error states. */
export function ExceptionsBlock(props: ExceptionsProps): ReactNode {
  const rules = useRules(props.scope);
  if (rules.isError) return <LoadError error={rules.error} onRetry={() => void rules.refetch()} />;
  if (props.scope === null || !rules.isSuccess) return <LoadingRows />;
  return <Loaded {...props} rules={rules.data} />;
}
