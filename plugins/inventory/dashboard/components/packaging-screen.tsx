import { type StoreScope, TapButton, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { PackagingView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { PACKAGING_PAGE_TEST_ID } from '../constants';
import { inUseFirst, type PackagingAction, packagingRightsOf, type PackagingRights } from '../model/packaging';
import { usePackages } from '../queries';
import { LoadError, LoadingRows } from './list-states';
import { PackagingAdjustDialog } from './packaging-adjust-dialog';
import { PackagingArchiveDialog } from './packaging-archive-dialog';
import { PackagingFormDialog } from './packaging-form-dialog';
import { PackagingList } from './packaging-list';

interface Opened {
  readonly action: PackagingAction;
  readonly packaging: PackagingView | null;
}

interface OpenedDialogProps {
  readonly scope: StoreScope | null;
  readonly rights: PackagingRights;
  readonly opened: Opened;
  readonly onClose: () => void;
}

function OpenedDialog({ scope, rights, opened: { action, packaging }, onClose }: OpenedDialogProps): ReactNode {
  if (packaging === null || action === 'edit') {
    return <PackagingFormDialog {...{ scope, rights, packaging, onClose }} />;
  }
  if (action === 'adjust') return <PackagingAdjustDialog {...{ scope, packaging, onClose }} />;
  return <PackagingArchiveDialog {...{ scope, packaging, onClose }} />;
}

interface PackagingBodyProps {
  readonly packages: readonly PackagingView[];
  readonly rights: PackagingRights;
  readonly onOpen: (action: PackagingAction, packaging: PackagingView | null) => void;
}

function PackagingBody({ packages, rights, onOpen }: PackagingBodyProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <p className="text-muted-foreground max-w-prose text-sm">{i18n._('inventory.packaging-hint')}</p>
      {rights.canEdit && (
        <div>
          <TapButton
            onClick={() => {
              onOpen('edit', null);
            }}
          >
            {i18n._('inventory.packaging-add')}
          </TapButton>
        </div>
      )}
      {packages.length === 0 ? (
        <EmptyState
          title={i18n._('inventory.packaging-empty-title')}
          description={i18n._('inventory.packaging-empty-body')}
        />
      ) : (
        <PackagingList packages={inUseFirst(packages)} rights={rights} onOpen={onOpen} />
      )}
    </>
  );
}

export function PackagingScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const rights = packagingRightsOf(useHeldPermissions(scope));
  const list = usePackages(scope);
  const [opened, setOpened] = useState<Opened | null>(null);
  const retry = () => void list.refetch();
  const open = (action: PackagingAction, packaging: PackagingView | null): void => {
    setOpened({ action, packaging });
  };
  if (list.data === undefined) {
    return list.isError ? <LoadError error={list.error} onRetry={retry} /> : <LoadingRows />;
  }
  return (
    <div data-testid={PACKAGING_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      {list.isError && <LoadError error={list.error} onRetry={retry} />}
      <PackagingBody packages={list.data.packages} rights={rights} onOpen={open} />
      {opened !== null && (
        <OpenedDialog
          {...{ scope, rights, opened }}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
