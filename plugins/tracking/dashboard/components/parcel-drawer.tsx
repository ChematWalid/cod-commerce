import { isolateLtr, type TrackingDetail } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { DRAWER_TEST_ID } from '../constants';
import { usePlaceNames } from '../hooks/use-place-names';
import { useParcelDetail } from '../queries';
import { TapButton } from './atoms';
import { DrawerActions } from './drawer-actions';
import { DrawerBody } from './drawer-body';
import { LoadError, LoadingRows } from './list-states';
import { PageDialogs, type PageDialog, type PageDialogsProps } from './page-dialogs';
import { numberOf } from './parcel-cells';

interface ParcelDrawerProps extends PageDialogsProps {
  readonly orderId: string;
  readonly canPrint: boolean;
  readonly onDialog: (dialog: PageDialog) => void;
  readonly onCloseDrawer: () => void;
}

interface DrawerHeaderProps {
  readonly detail: TrackingDetail | undefined;
  readonly onClose: () => void;
}

function DrawerHeader({ detail, onClose }: DrawerHeaderProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <SheetHeader>
      <TapButton variant="ghost" className="self-end" onClick={onClose}>
        {i18n._('tracking.close')}
      </TapButton>
      <SheetTitle>
        {detail === undefined
          ? i18n._('tracking.parcel')
          : i18n._('tracking.parcel-of', { number: isolateLtr(numberOf(detail)) })}
      </SheetTitle>
      <SheetDescription>{i18n._('tracking.drawer-hint')}</SheetDescription>
    </SheetHeader>
  );
}

/** One parcel: where it is, what happened and what can be done. Its dialogs nest inside it, so it stays open. */
export function ParcelDrawer({ orderId, canPrint, onDialog, onCloseDrawer, ...dialogs }: ParcelDrawerProps): ReactNode {
  const { i18n } = useLingui();
  const detail = useParcelDetail(dialogs.scope, orderId);
  const found = detail.data;
  const place = usePlaceNames(found === undefined ? [] : [found.wilayaCode]);
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onCloseDrawer();
      }}
    >
      {/* The drawer comes in from the reading end; its own close button replaces the untranslated 32 px one. */}
      <SheetContent
        data-testid={DRAWER_TEST_ID}
        side={i18n.locale.startsWith('ar') ? 'left' : 'right'}
        showCloseButton={false}
        className="overflow-y-auto data-[side=left]:w-full data-[side=right]:w-full"
      >
        <DrawerHeader detail={found} onClose={onCloseDrawer} />
        <div className="px-4" aria-busy={detail.isFetching}>
          {detail.isError && <LoadError error={detail.error} onRetry={() => void detail.refetch()} />}
          {found === undefined && !detail.isError && <LoadingRows />}
          {found !== undefined && <DrawerBody detail={found} place={place} />}
        </div>
        {found !== undefined && (
          <SheetFooter className="flex-row flex-wrap">
            <DrawerActions detail={found} canPrint={canPrint} actions={dialogs.actions} onDialog={onDialog} />
          </SheetFooter>
        )}
        <PageDialogs {...dialogs} />
      </SheetContent>
    </Sheet>
  );
}
