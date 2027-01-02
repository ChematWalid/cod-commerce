import { ChoiceGroup, TextAreaField, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_LIMITS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { BY_HAND_GOODS_TEST_ID } from '../constants';
import {
  byHandBodyOf,
  type ByHandForm,
  GOODS_HINT_IDS,
  GOODS_LABEL_IDS,
  moneyMessageIdOf,
  NOTHING_SAID,
} from '../model/parcel-doubt';
import { ParcelAnswerForm, type ParcelAnswerProps } from './parcel-answer-form';

export function ByHandAnswerForm(props: ParcelAnswerProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(props.scope);
  const [form, setForm] = useState<ByHandForm>(NOTHING_SAID);
  const { goods, note } = form;
  return (
    <ParcelAnswerForm {...props} body={byHandBodyOf(props.doubt, form)}>
      {(isChecked) => (
        <>
          <ChoiceGroup
            legendId="carriers.by-hand-question"
            testId={BY_HAND_GOODS_TEST_ID}
            value={goods}
            labelIds={GOODS_LABEL_IDS}
            errorId={isChecked && goods === undefined ? 'carriers.by-hand-answer-needed' : undefined}
            onChange={(next) => {
              setForm({ ...form, goods: next });
            }}
          />
          <p className="text-muted-foreground text-sm" aria-live="polite">
            {goods !== undefined && i18n._(GOODS_HINT_IDS[goods])}
          </p>
          <p className="text-sm">{i18n._(moneyMessageIdOf(held))}</p>
          <TextAreaField
            label={i18n._('carriers.by-hand-note')}
            maxLength={CARRIER_LIMITS.byHandNoteMax}
            value={note}
            onChange={(next) => {
              setForm({ ...form, note: next });
            }}
          />
        </>
      )}
    </ParcelAnswerForm>
  );
}
