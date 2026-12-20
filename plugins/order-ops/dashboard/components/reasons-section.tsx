import { ConfirmDeleteDialog, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, EmptyState } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { ADD_REASON_TEST_ID, REASON_LIST_TEST_ID, REQUIRE_REASON_TEST_ID, SEED_REASONS_TEST_ID } from '../constants';
import type { CancelReasonDto, OrderSettingsDto } from '../dto';
import { useSettingsWrite } from '../hooks/use-settings-write';
import { type DialogTarget, editorOf, NEW_REASON_FORM, reasonFormOf } from '../model/forms';
import { canSeedSuggested } from '../model/reasons';
import { archiveCancelReason, seedSuggestedReasons, useCancelReasons } from '../queries';
import { ReadState } from './form-fields';
import { ReasonDialog } from './reason-dialog';
import { ReasonTable } from './reason-table';
import { SettingsSwitch } from './settings-switch';

/** What the archive confirmation shows: the reason's name and the catalogue ids. */
const ARCHIVE_DIALOG_PROPS = {
  nameOf: (reason: CancelReasonDto) => reason.name,
  messageIds: {
    title: 'order-ops.archive-title',
    body: 'order-ops.archive-body',
    cancel: 'order-ops.cancel',
    confirm: 'order-ops.archive',
  },
};

interface ReasonsSectionProps {
  readonly scope: StoreScope | null;
  readonly settings: OrderSettingsDto | undefined;
  readonly canEdit: boolean;
}

interface ToolbarProps {
  readonly scope: StoreScope | null;
  readonly seedable: boolean;
  readonly onAdd: () => void;
}

/** "Use suggested reasons" while the business has none (seeded once), and "Add reason". */
function ReasonToolbar({ scope, seedable, onAdd }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const seed = useSettingsWrite({ write: () => seedSuggestedReasons(scope), doneId: 'order-ops.reasons-seeded' });
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {seedable && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-testid={SEED_REASONS_TEST_ID}
          disabled={seed.isPending}
          aria-busy={seed.isPending}
          onClick={() => {
            seed.mutate(undefined);
          }}
        >
          {i18n._('order-ops.reasons-seed')}
        </Button>
      )}
      <Button type="button" className="min-h-11" data-testid={ADD_REASON_TEST_ID} onClick={onAdd}>
        {i18n._('order-ops.reason-add')}
      </Button>
    </div>
  );
}

interface ReasonListProps {
  readonly scope: StoreScope | null;
  readonly canEdit: boolean;
  readonly onOpen: (target: DialogTarget<CancelReasonDto>) => void;
  readonly onArchive: (reason: CancelReasonDto) => void;
}

function ReasonList({ scope, canEdit, onOpen, onArchive }: ReasonListProps): ReactNode {
  const { i18n } = useLingui();
  const reasons = useCancelReasons(scope);
  if (!reasons.isSuccess) return <ReadState failed={reasons.isError} onRetry={() => void reasons.refetch()} />;
  const toolbar = canEdit && (
    <ReasonToolbar
      scope={scope}
      seedable={canSeedSuggested(reasons.data)}
      onAdd={() => {
        onOpen('new');
      }}
    />
  );
  if (reasons.data.length === 0) {
    return (
      <EmptyState
        size="compact"
        title={i18n._('order-ops.reasons-empty-title')}
        description={i18n._('order-ops.reasons-empty-body')}
      >
        {toolbar}
      </EmptyState>
    );
  }
  return (
    <>
      {toolbar}
      <ReasonTable reasons={reasons.data} canEdit={canEdit} onEdit={onOpen} onArchive={onArchive} />
    </>
  );
}

interface ArchiveDialogProps {
  readonly scope: StoreScope | null;
  readonly reason: CancelReasonDto | null;
  readonly onClose: () => void;
}

/** Asks before a reason is archived: kept on past orders, never chosen again. */
function ArchiveDialog({ scope, reason, onClose }: ArchiveDialogProps): ReactNode {
  const archive = useSettingsWrite({
    write: (id: string) => archiveCancelReason(scope, id),
    doneId: 'order-ops.reason-archived',
    onDone: onClose,
  });
  return (
    <ConfirmDeleteDialog
      item={reason}
      {...ARCHIVE_DIALOG_PROPS}
      pending={archive.isPending}
      onConfirm={(chosen) => {
        archive.mutate(chosen.id);
      }}
      onClose={onClose}
    />
  );
}

/** Cancel reasons: the "Require a reason when cancelling" switch, the list, its dialogs and the archive confirmation. */
export function ReasonsSection({ scope, settings, canEdit }: ReasonsSectionProps): ReactNode {
  const [target, setTarget] = useState<DialogTarget<CancelReasonDto>>(null);
  const [archiving, setArchiving] = useState<CancelReasonDto | null>(null);
  const editor = editorOf(target, NEW_REASON_FORM, reasonFormOf);
  return (
    <div className="grid gap-4" data-testid={REASON_LIST_TEST_ID}>
      <SettingsSwitch
        scope={scope}
        field="requireCancelReason"
        settings={settings}
        canEdit={canEdit}
        labelId="order-ops.require-reason"
        hintId="order-ops.require-reason-hint"
        testId={REQUIRE_REASON_TEST_ID}
      />
      <ReasonList scope={scope} canEdit={canEdit} onOpen={setTarget} onArchive={setArchiving} />
      {editor !== null && (
        <ReasonDialog
          key={editor.id ?? 'new'}
          scope={scope}
          editor={editor}
          onClose={() => {
            setTarget(null);
          }}
        />
      )}
      <ArchiveDialog
        scope={scope}
        reason={archiving}
        onClose={() => {
          setArchiving(null);
        }}
      />
    </div>
  );
}
