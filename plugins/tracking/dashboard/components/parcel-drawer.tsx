import { isolateLtr, type TrackingDetail } from '@cod/shared';
import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@vendure/dashboard';
import { type ReactNode, type RefObject, useEffect } from 'react';
import { DRAWER_TEST_ID } from '../constants';
import { usePlaceNames } from '../hooks/use-place-names';
import { isNotFound } from '../model/errors';
import { isTakenBack } from '../model/parcel-view';
import { useParcelDetail } from '../queries';
import { DrawerActions } from './drawer-actions';
import { DrawerBody } from './drawer-body';
import { LoadError, LoadingRows } from './list-states';
import { PageDialogs, type PageDialog, type PageDialogsProps } from './page-dialogs';
import { numberOf } from './parcel-cells';

interface ParcelDrawerProps extends Omit<PageDialogsProps, 'heading'> {
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly orderId: string;
  readonly onDialog: (dialog: PageDialog) => void;
  readonly onCloseDrawer: () => void;
}

interface DrawerHeaderProps {
  readonly detail: TrackingDetail | undefined;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly onClose: () => void;
}

function DrawerHeader({ detail, heading, onClose }: DrawerHeaderProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <SheetHeader>
      <TapButton variant="ghost" className="self-end" onClick={onClose}>
        {i18n._('tracking.close')}
      </TapButton>
      <SheetTitle ref={heading} tabIndex={-1}>
        {detail === undefined
          ? i18n._('tracking.parcel')
          : i18n._('tracking.parcel-of', { number: isolateLtr(numberOf(detail)) })}
      </SheetTitle>
      <SheetDescription>{i18n._('tracking.drawer-hint')}</SheetDescription>
    </SheetHeader>
  );
}

/** An undispatched parcel has nothing left to show; its results stay, as the page shows them without a drawer. */
function useCloseOnceTakenBack(takenBack: boolean, close: () => void): void {
  useEffect(() => {
    if (takenBack) close();
    // `close` is new each render: only the parcel leaving may run this.
  }, [takenBack]);
}

/** One parcel: where it is, what happened and what can be done. Its dialogs nest inside it, so it stays open. */
export function ParcelDrawer({ orderId, onDialog, onCloseDrawer, ...dialogs }: ParcelDrawerProps): ReactNode {
  const { i18n } = useLingui();
  const detail = useParcelDetail(dialogs.scope, orderId);
  // The last answer stays while a refetch runs, but not once the parcel is gone.
  const found = isNotFound(detail.error) ? undefined : detail.data;
  useCloseOnceTakenBack(isTakenBack(dialogs.actions.run, orderId), onCloseDrawer);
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
        <DrawerHeader detail={found} heading={dialogs.heading} onClose={onCloseDrawer} />
        <div className="px-4" aria-busy={detail.isFetching}>
          {detail.isError && <LoadError error={detail.error} onRetry={() => void detail.refetch()} />}
          {found === undefined && !detail.isError && <LoadingRows />}
          {found !== undefined && <DrawerBody detail={found} place={place} />}
        </div>
        {found !== undefined && (
          <SheetFooter className="flex-row flex-wrap">
            <DrawerActions detail={found} actions={dialogs.actions} onDialog={onDialog} />
          </SheetFooter>
        )}
        <PageDialogs {...dialogs} />
      </SheetContent>
    </Sheet>
  );
}
