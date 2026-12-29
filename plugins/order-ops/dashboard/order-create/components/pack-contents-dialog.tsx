import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type PackPicks, stillOpen } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { CardEmpty, CardError, CardSkeleton } from '../../order-detail/components/states';
import { PACK_DIALOG_TEST_ID } from '../constants';
import type { LineDraft, PackChoice } from '../model/form';
import { packChoiceOf, type StaffPositionState, staffStatesOf } from '../model/pack-choice';
import { usePackOptions } from '../queries';
import { PackPositionFields } from './pack-position-fields';

interface PackContentsDialogProps {
  readonly scope: StoreScope | null;
  readonly line: LineDraft;
  readonly finalFocus: () => HTMLElement | true;
  readonly onChoose: (choice: PackChoice) => void;
  readonly onClose: () => void;
}

function StillToChoose({ states }: { readonly states: readonly StaffPositionState[] }): ReactNode {
  const { i18n } = useLingui();
  const names = stillOpen(states).map(({ position }) => isolateName(position.productName));
  if (names.length === 0) return null;
  const products = new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(names);
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._('order-ops.pack-still-to-choose', { products })}
    </p>
  );
}

interface PackFieldsProps {
  readonly options: ReturnType<typeof usePackOptions>;
  readonly states: readonly StaffPositionState[];
  readonly onPicks: (picks: PackPicks) => void;
}

function PackFields({ options, states, onPicks }: PackFieldsProps): ReactNode {
  if (options.data === undefined) {
    return options.isError ? <CardError onRetry={() => void options.refetch()} /> : <CardSkeleton />;
  }
  if (states.length === 0) return <CardEmpty messageId="order-ops.pack-unavailable" />;
  const picks = Object.fromEntries(states.map(({ position, units }) => [position.position, units]));
  return states.map((state) => (
    <PackPositionFields
      key={state.position.position}
      state={state}
      onUnits={(units) => {
        onPicks({ ...picks, [state.position.position]: units });
      }}
    />
  ));
}

export function PackContentsDialog(props: PackContentsDialogProps): ReactNode {
  const { scope, line, finalFocus, onChoose, onClose } = props;
  const { i18n } = useLingui();
  const options = usePackOptions(scope, line.variantId);
  const [picks, setPicks] = useState<PackPicks | null>(null);
  const [isAsking, setAsking] = useState(false);
  const states = options.data === undefined ? [] : staffStatesOf(options.data, picks, line.contents);
  const submit = {
    label: i18n._('order-ops.pack-use-choice'),
    onSubmit: () => {
      const choice = packChoiceOf(states);
      if (choice === null) setAsking(true);
      else onChoose(choice);
    },
  };
  return (
    <Modal
      testId={PACK_DIALOG_TEST_ID}
      title={i18n._('order-ops.pack-dialog-title', {
        pack: isolateName(line.name ?? i18n._('order-ops.detail-item-removed')),
      })}
      description={i18n._('order-ops.pack-dialog-hint')}
      closeLabel={i18n._('order-ops.cancel')}
      submit={states.length === 0 ? undefined : submit}
      finalFocus={finalFocus}
      onClose={onClose}
    >
      <PackFields options={options} states={states} onPicks={setPicks} />
      {isAsking && <StillToChoose states={states} />}
    </Modal>
  );
}
